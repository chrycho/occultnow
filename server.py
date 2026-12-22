#!/usr/bin/env python3
"""Local server and LIneA proxy for the phone display."""
from __future__ import annotations
import argparse,json,math,mimetypes,re,socket,threading,time,urllib.error,urllib.parse,urllib.request,webbrowser
from http.client import HTTPException
from datetime import datetime,time as daytime,timedelta,timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import proxy_limits as limits
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parent
STATIC_DIR=ROOT/"public"/"dashboard"
API_URL="https://solarsystem.linea.org.br/api/occultations/"
CACHE_SECONDS=10*60
PREDICTION_CACHE_SECONDS=3*60*60

_responses = limits.ResponseCache()
_cache = _responses.entries

def bounded(q,key,default,low,high):
    if key not in q:
        return default
    try:
        value = float(q[key][0])
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{key} must be numeric") from exc
    if not low <= value <= high:
        raise ValueError(f"{key} must be between {low} and {high}")
    return value

# Retorna um filtro numérico opcional; campos vazios não são enviados à API.
def optional_bounded(q,key,low,high):
    raw=q.get(key,[""])[0].strip()
    if not raw:return None
    try:value=float(raw)
    except (TypeError,ValueError):raise ValueError(f"{key} must be numeric")
    if not low<=value<=high:raise ValueError(f"{key} must be between {low} and {high}")
    return f"{value:g}"

# Coordenadas não recebem valores padrão: devem ser informadas pelo usuário.
def required_coordinate(q,key,low,high):
    raw=q.get(key,[""])[0].strip()
    if not raw:raise ValueError(f"{key} is required")
    try:value=float(raw)
    except (TypeError,ValueError):raise ValueError(f"{key} must be numeric")
    if not low<=value<=high:raise ValueError(f"{key} must be between {low} and {high}")
    return value

# Mantém somente os campos da API que podem ser úteis para a interface.
def compact(e):
    keys=("id","name","date_time","g_star","magnitude_drop","event_duration","closest_approach","position_angle","velocity","delta","instant_uncertainty","closest_approach_uncertainty","closest_approach_uncertainty_km","moon_separation","moon_illuminated_fraction","sun_elongation","created_at","ephemeris_version","bsp_source","bsp_planetary","diameter","base_dynclass","dynclass","ra_star_candidate","dec_star_candidate","ra_star_with_pm","dec_star_with_pm")
    return {k:e.get(k) for k in keys}

# Converte os filtros recebidos do navegador nos parâmetros esperados pelo Portal.
def observation_timezone(name):
    match=re.fullmatch(r"UTC([+-])(\d{2}):(\d{2})",name)
    if match:
        sign,hours,minutes=match.groups()
        offset=(int(hours)*60+int(minutes))*(1 if sign=="+" else -1)
        if int(minutes)<60 and -720<=offset<=840:
            return timezone(timedelta(minutes=offset))
        raise ValueError("UTC offset must be between UTC-12:00 and UTC+14:00")
    try:return ZoneInfo(name)
    except (KeyError,ValueError) as exc:
        raise ValueError("timezone must be a valid IANA identifier or UTC offset (UTC+HH:MM or UTC-HH:MM)") from exc

def event_url(q):
    period=q.get("period",[""])[0].strip()
    durations={"next24h":timedelta(hours=24),"nextweek":timedelta(days=7),"nextmonth":timedelta(days=30)}
    if period and period not in durations:
        raise ValueError("Unknown period")
    if any(len(values) != 1 for values in q.values()):
        raise ValueError("Repeated query parameter")
    if q.get("nightside", ["true"])[0].lower() not in {"1","true","yes","on","0","false","no","off"}:
        raise ValueError("Invalid nightside filter")
    if q.get("refresh", ["0"])[0] not in {"0","1"}:
        raise ValueError("Invalid refresh flag")
    exact = "date_time_after" in q or "date_time_before" in q
    if sum((exact, bool(period), "date_from" in q or "date_to" in q)) > 1:
        raise ValueError("Choose only one date range format")
    if exact:
        try:
            start, end = (datetime.fromisoformat(q.get(key, [""])[0].replace("Z", "+00:00"))
                          for key in ("date_time_after", "date_time_before"))
        except ValueError as exc:
            raise ValueError("Both dates must include a valid ISO date and time") from exc
        if start.tzinfo is None or end.tzinfo is None or end <= start:
            raise ValueError("Expected an increasing interval with time zones")
    elif period in durations:
        start=datetime.now(timezone.utc)
        end=start+durations[period]
    elif q.get("date_from") or q.get("date_to"):
        date_from=q.get("date_from",[""])[0].strip()
        date_to=q.get("date_to",[""])[0].strip()
        if not date_from or not date_to:raise ValueError("date_from and date_to must be provided together")
        try:start_day=datetime.strptime(date_from,"%Y-%m-%d").date();end_day=datetime.strptime(date_to,"%Y-%m-%d").date()
        except ValueError as exc:raise ValueError("dates must use YYYY-MM-DD") from exc
        if end_day<start_day:raise ValueError("date_to must be on or after date_from")
        timezone_name=q.get("timezone",["UTC"])[0]
        local_timezone=observation_timezone(timezone_name)
        start=datetime.combine(start_day,daytime.min,tzinfo=local_timezone)
        end=datetime.combine(end_day+timedelta(days=1),daytime.min,tzinfo=local_timezone)
    else:
        start=datetime.now(timezone.utc)
        end=start+timedelta(hours=24)
    # Em atualizações incrementais, começa logo após o evento mais recente já salvo.
    after=q.get("after",[""])[0].strip()
    if after:
        try:incremental_start=datetime.fromisoformat(after.replace("Z","+00:00"))
        except ValueError as exc:raise ValueError("after must be a valid ISO date and time") from exc
        if incremental_start.tzinfo is None:raise ValueError("after must include a time zone")
        incremental_start=incremental_start.astimezone(timezone.utc)
        if incremental_start>start:start=incremental_start
    span = end.astimezone(timezone.utc) - start.astimezone(timezone.utc)
    if span <= timedelta(0):
        raise ValueError("Start must precede end")
    if span > timedelta(days=31):
        raise ValueError("Use intervals of at most 31 days per request")
    if q.get("base_dynclass", [""])[0] and q.get("dynclass", [""])[0]:
        raise ValueError("Choose only one dynamic class filter")
    limit = bounded(q, "limit", 50, 1, 100)
    if not float(limit).is_integer():
        raise ValueError("limit must be an integer")
    params={"date_time_after":start.astimezone(timezone.utc).isoformat().replace("+00:00","Z"),"date_time_before":end.astimezone(timezone.utc).isoformat().replace("+00:00","Z"),"latitude":f'{required_coordinate(q,"latitude",-90,90):.6f}',"longitude":f'{required_coordinate(q,"longitude",-180,180):.6f}',"location_radius":f'{bounded(q,"radius",100,1,2000):g}',"magnitude_max":f'{bounded(q,"magnitude",15,-10,30):g}',"closest_approach_uncertainty_km_max":f'{bounded(q,"uncertainty",200,0,100000):g}',"nightside":str(q.get("nightside",["true"])[0].lower() in {"1","true","yes","on"}).lower(),"ordering":"date_time","pageSize":str(int(limit))}
    for key in ("base_dynclass", "dynclass"):
        value = q.get(key, [""])[0].strip()
        if value:
            if not re.fullmatch(r"[A-Za-z0-9 .:>_-]{1,100}", value):
                raise ValueError("Invalid dynamic class")
            params[key] = value
    optional_filters={"magnitude_drop_min":optional_bounded(q,"magnitude_drop",1,24),"event_duration_min":optional_bounded(q,"event_duration",0,100000),"diameter_min":optional_bounded(q,"diameter_min",0,1000000),"diameter_max":optional_bounded(q,"diameter_max",0,1000000)}
    if optional_filters["diameter_min"] and optional_filters["diameter_max"]:
        if float(q["diameter_min"][0]) > float(q["diameter_max"][0]):
            raise ValueError("Minimum diameter cannot exceed maximum diameter")
    params.update({key:value for key,value in optional_filters.items() if value is not None})
    return f"{API_URL}?{urllib.parse.urlencode(params)}"

# Faz uma requisição HTTP externa esperando uma resposta JSON.
def get_json(url,timeout=45):
    req=urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"Occultation-Phone-Display/2.0"})
    limits.outbound.reserve()
    try:
        with urllib.request.urlopen(req, timeout=min(timeout, limits.remaining())) as response:
            body = limits.read_body(response)
            try:
                return json.loads(body)
            except (UnicodeError, ValueError, RecursionError) as exc:
                raise PaginationError("Invalid remote response") from exc
    except urllib.error.HTTPError as exc:
        delay = limits.retry_seconds(exc.headers.get("Retry-After") if exc.headers else None)
        if delay is not None or exc.code in (429, 503):
            limits.outbound.pause(delay if delay is not None else 5)
        exc.close()
        raise

class PaginationError(Exception):
    """A resposta remota não permite garantir que a busca esteja completa."""

class EventDetailsError(Exception):
    """O serviço remoto não retornou dados válidos para os detalhes do evento."""

def validate_event(row):
    identifier = row.get("id")
    if type(identifier) not in (str, int) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", str(identifier)):
        raise EventDetailsError("Remote service returned an invalid event identifier")
    try:
        instant = datetime.fromisoformat(row["date_time"].replace("Z", "+00:00"))
        if instant.tzinfo is None:
            raise ValueError
    except (KeyError, AttributeError, TypeError, ValueError) as exc:
        raise EventDetailsError("Remote service returned an invalid event date") from exc
    return str(identifier)

def get_event_details(url):
    payload=get_json(url)
    if not isinstance(payload,dict):
        raise EventDetailsError("Remote service returned invalid event details")
    if validate_event(payload)!=urllib.parse.urlsplit(url).path.rstrip("/").rsplit("/",1)[-1]:
        raise EventDetailsError("Remote service returned a different event")
    extra=("ra_star_deg","dec_star_deg","ra","dec","vel","geocentric_distance","ca","pa","pmra","pmdec","off_ra","off_dec","predict_step","diameter_err_min","diameter_err_max")
    return {**compact(payload),**{key:payload.get(key) for key in extra}}

def get_event_paths(url):
    payload=get_json(url)
    if not isinstance(payload,dict):raise EventDetailsError("Remote service returned an invalid shadow path")
    lat=payload.get("central_path_latitude");lon=payload.get("central_path_longitude")
    if not isinstance(lat,list) or not isinstance(lon,list) or len(lat)!=len(lon) or len(lat)<2:
        raise EventDetailsError("Remote service returned an invalid shadow path")
    for latitude,longitude in zip(lat,lon):
        try:
            if isinstance(latitude,bool) or isinstance(longitude,bool):raise ValueError
            a,b=float(latitude),float(longitude)
            if not math.isfinite(a) or not math.isfinite(b) or not -90<=a<=90:raise ValueError
        except (TypeError,ValueError,OverflowError) as exc:
            raise EventDetailsError("Remote shadow path contains invalid coordinates") from exc
    keys=("datetime","diameter","central_path_latitude","central_path_longitude","warning")
    return {key:payload.get(key) for key in keys}

def get_all_events(url):
    """Segue `next` usando `page`, mantendo os mesmos filtros em todas as páginas."""
    parsed=urllib.parse.urlsplit(url)
    params=urllib.parse.parse_qs(parsed.query)
    params.pop("page",None)
    page=1
    visited=set()
    identifiers=set()
    events=[]
    count=None
    received=0
    while True:
        if page in visited:raise PaginationError("Remote pagination repeated a page; please retry the search")
        if len(visited) >= limits.MAX_PAGES:
            raise limits.LimitExceeded
        visited.add(page)
        params["page"]=[str(page)]
        page_url=urllib.parse.urlunsplit(parsed._replace(query=urllib.parse.urlencode(params,doseq=True)))
        payload=get_json(page_url)
        if isinstance(payload,list):
            rows=payload
            next_page=None
        elif isinstance(payload,dict):
            rows=payload.get("results",payload.get("data"))
            next_page=payload.get("next")
            if "pageParam" in payload and payload["pageParam"]!=page:
                raise PaginationError("Remote service returned the wrong page; please retry the search")
            remote_count=payload.get("count")
            if remote_count is not None:
                if type(remote_count) is not int or remote_count<0:
                    raise PaginationError("Remote service returned an invalid result count")
                if count is not None and count!=remote_count:
                    raise PaginationError("Remote results changed during pagination; please retry the search")
                count=remote_count
        else:
            raise PaginationError("Remote service returned an invalid event response")
        if not isinstance(rows,list) or any(not isinstance(row,dict) for row in rows):
            raise PaginationError("Remote service returned invalid event rows")
        received+=len(rows)
        if received > limits.MAX_EVENTS or (count is not None and count > limits.MAX_EVENTS):
            raise limits.LimitExceeded
        for row in rows:
            identifier = validate_event(row)
            if identifier in identifiers:
                raise PaginationError("Remote service repeated an event identifier")
            identifiers.add(identifier)
            events.append(compact(row))
        if next_page is None:
            if count is not None and received!=count:
                raise PaginationError("Remote pagination ended before all results were received; please retry the search")
            return {"events":events,"count":received,"pages":len(visited)}
        if type(next_page) is not int or next_page != page + 1 or not rows:
            raise PaginationError("Remote service returned invalid pagination; please retry the search")
        if count is not None and received>=count:
            raise PaginationError("Remote pagination exceeds the result count; please retry the search")
        page=next_page

# Cada entrada guarda o vencimento. Falhas não substituem resultados completos.
def cached(url, loader, *, refresh=False):
    if loader is get_all_events:
        def predictions(key):
            return {**loader(key), "fetchedAt": int(time.time() * 1000)}
        return _responses.get(url, predictions, PREDICTION_CACHE_SECONDS, refresh)
    return _responses.get(url, loader, CACHE_SECONDS, refresh)


def api_response(path, query):
    """Rotas comuns ao servidor local e à aplicação WSGI."""
    try:
        if path == "/api/health":
            return {"ok": True}, HTTPStatus.OK
        if path == "/api/events":
            params = urllib.parse.parse_qs(query, keep_blank_values=True, max_num_fields=40)
            url = event_url(params)
            payload, hit = cached(url, get_all_events, refresh=params.get("refresh") == ["1"])
        else:
            match = re.fullmatch(r"/api/events/([^/]+)(/paths)?", path)
            if not match:
                return {"error": "Unknown API route"}, HTTPStatus.NOT_FOUND
            identifier = urllib.parse.unquote(match[1])
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", identifier):
                raise ValueError("Invalid event identifier")
            paths = bool(match[2])
            url = f"{API_URL}{identifier}/" + ("get_occultation_paths/" if paths else "")
            value, hit = cached(url, get_event_paths if paths else get_event_details)
            payload = {"paths" if paths else "event": value}
        return {**payload, "cached": hit, "source": "LIneA Solar System Portal"}, HTTPStatus.OK
    except limits.Busy as exc:
        return {"error": "Server busy.", "code": "busy", "retryAfter": exc.delay}, HTTPStatus.TOO_MANY_REQUESTS
    except limits.LimitExceeded:
        return {"error": "Too many results. Narrow the interval or filters.", "code": "result_limit"}, HTTPStatus.UNPROCESSABLE_ENTITY
    except json.JSONDecodeError:
        return {"error": "Invalid remote response"}, HTTPStatus.BAD_GATEWAY
    except ValueError as exc:
        return {"error": str(exc)}, HTTPStatus.BAD_REQUEST
    except (PaginationError, EventDetailsError) as exc:
        return {"error": str(exc)}, HTTPStatus.BAD_GATEWAY
    except urllib.error.HTTPError as exc:
        status = HTTPStatus(exc.code) if exc.code in (429, 503, 504) else HTTPStatus.BAD_GATEWAY
        payload = {"error": f"Remote service returned HTTP {exc.code}", "upstreamStatus": exc.code}
        if exc.code == 504:
            payload["error"] = "Remote service timed out"
        delay = limits.retry_seconds(exc.headers.get("Retry-After") if exc.headers else None)
        if delay is not None:
            payload["retryAfter"] = delay
        return payload, status
    except (HTTPException, ConnectionError):
        return {"error": "Could not reach remote service"}, HTTPStatus.BAD_GATEWAY
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, TimeoutError):
            return {"error": "Remote service timed out"}, HTTPStatus.GATEWAY_TIMEOUT
        return {"error": "Could not reach remote service"}, HTTPStatus.BAD_GATEWAY
    except (TimeoutError, socket.timeout):
        return {"error": "Remote service timed out"}, HTTPStatus.GATEWAY_TIMEOUT
    except OverflowError:
        return {"error": "Date out of range"}, HTTPStatus.BAD_REQUEST
    except Exception:
        return {"error": "Unexpected server error"}, HTTPStatus.INTERNAL_SERVER_ERROR


class Handler(SimpleHTTPRequestHandler):
    # Também serve os arquivos estáticos da pasta do dashboard.
    server_version="OccDisplay/2.0"
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(STATIC_DIR),**kw)
    def send_json(self,p,status=HTTPStatus.OK):
        body = json.dumps(p, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if "retryAfter" in p:
            self.send_header("Retry-After", str(p["retryAfter"]))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path.startswith("/api/"):
            self.send_json(*api_response(parsed.path, parsed.query))
            return
        super().do_GET()

    def log_request(self, code="-", size="-"):
        # Evita registrar coordenadas na saída do servidor local.
        self.log_message("%s %s %s", self.command, self.path.partition("?")[0], code)

    def end_headers(self):self.send_header("Referrer-Policy","no-referrer");self.send_header("X-Frame-Options","SAMEORIGIN");self.send_header("Cache-Control","no-store, no-cache, must-revalidate, max-age=0");self.send_header("Pragma","no-cache");self.send_header("Expires","0");super().end_headers()

def main():
    # Argumentos permitem escolher a interface de rede e a porta sem editar o código.
    p=argparse.ArgumentParser(description="Run the phone occultation display");p.add_argument("--host",default="0.0.0.0");p.add_argument("--port",type=int,default=8000);p.add_argument("--no-browser",action="store_true");a=p.parse_args();mimetypes.add_type("text/javascript",".js");server=ThreadingHTTPServer((a.host,a.port),Handler)

    # Descobre o IP da rede local para mostrar o endereço que será aberto no telefone.
    probe=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
    try:probe.connect(("8.8.8.8",80));local_ip=probe.getsockname()[0]
    except OSError:local_ip=socket.gethostbyname(socket.gethostname())
    finally:probe.close()
    url=f"http://{local_ip}:{a.port}";print(f"\nOccultation Display is running\nPhone: {url}\nComputer: http://127.0.0.1:{a.port}\nPress Ctrl+C to stop.\n");
    if not a.no_browser:threading.Timer(.5,lambda:webbrowser.open(f"http://127.0.0.1:{a.port}")).start()
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
if __name__=="__main__":main()
