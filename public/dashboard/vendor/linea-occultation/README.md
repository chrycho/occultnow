# Código de cálculo do LIneA

Origem: https://github.com/linea-it/tno

Commit: `2cc13a21946d4e44753cc9f04b3624d4cb67b566`.

Os arquivos `constants.js`, `angles.js`, `limits.js`, `geodesy.js`, `time.js`,
`event.js`, `geometry.js`, `statistics.js` e `localCircumstances.js` são cópias
sem alterações de `frontend/src/lib/occultation-tracks/` nesse commit.

`map-distance.js` vem de
`frontend/src/pages/PredictionEvents/partials/OccultationMap/geometry.js`.
Foram removidos apenas a constante não utilizada `DEG_TO_KM` e as funções de
deslocamento da trajetória `localToLatLon`, `normalizeLon` e
`shiftPathThroughClick`. O cálculo de distância foi preservado.

A licença MIT do repositório original está em `LICENSE`. Os comentários originais
preservam as referências a Lucky Star e SOFA/IAU.

O ponto de entrada do OccultNow é `../../local-circumstances.js`. Ele adapta
`localCircumstancesHelper.js`, o mapeamento de `endpointGeometry.js` e os ajustes
de `Map2DView.js`, com validação de entradas e sinalização de dados ausentes.
As diferenças deliberadas são documentadas no README principal.

Os módulos são locais e não requerem React, Leaflet ou bibliotecas externas.
