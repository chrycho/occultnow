# OccultNow

**Find, explore and follow upcoming stellar occultations from your observing site.**

OccultNow is a web application designed to help observers discover and follow stellar occultation predictions available through the LIneA Solar System Portal (SSP).

With a mobile-friendly interface, OccultNow provides quick access to upcoming events, prediction parameters and local observing circumstances, helping amateur and professional astronomers plan their observations.

## Main features

- Search for upcoming stellar occultations based on your observing location.
- Register and manage multiple observing sites.
- Obtain your current location using device geolocation.
- Filter predictions according to astronomical and observational parameters.
- Follow upcoming events with a real-time countdown.
- Explore local and geocentric circumstances.
- Check the occultation probability for your observing site.
- Access the original prediction on the Solar System Portal.
- Customize time formats, units and appearance.
- Refresh predictions on demand.
- Access previously loaded predictions offline.

## Getting started

OccultNow runs directly in your web browser. No user account is required.

### Installing OccultNow

OccultNow is a Progressive Web App (PWA), which means it can be installed on your smartphone, tablet or computer through a compatible browser.

1. Open OccultNow in your browser.
2. Open the browser menu.
3. Select **Install app** or **Add to Home Screen**.
4. Open OccultNow using the newly created icon.

You can also use OccultNow directly in your browser without installing it.

## 1. Set your observing location

Before searching for stellar occultations, you need to register an observing site.

1. Open the menu using the three-dot button.
2. Select **Locations**.
3. Press **ADD LOCATION**.
4. Enter a name for your observing site.
5. Enter its geographical coordinates or enable **Use autolocation**.
6. Check the UTC offset.
7. Press **SAVE LOCATION**.

Each observing site contains the following information:

| Parameter | Description |
|---|---|
| Name | Identification of your observing site. |
| Latitude | Geographic latitude in decimal degrees. |
| Longitude | Geographic longitude in decimal degrees. |
| Altitude | Optional altitude above sea level, in meters. |
| UTC offset | Time zone used for local time display and custom search dates. |

### Using your current location

Enable **Use autolocation** to obtain your geographical coordinates from your device. You may need to grant location permissions to your browser.

The coordinates are saved as a fixed observing location. OccultNow does not continuously track your position.

### Managing multiple observing sites

You can register multiple locations, such as your home, an observatory or a temporary observing station.

Select the circle next to a location to make it active. You can also change the active location directly from the **Search** screen.

After changing your observing location, perform a new search to update the list of predictions.

> **Note:** The automatic time zone uses your device's time zone, not the geographical coordinates of the observing site. When registering a remote location, check its UTC offset manually.

## 2. Search for stellar occultations

Open the **Search** tab to find upcoming events for your active observing location.

### Select a period

Choose **From** and **To** in your device’s local time. The initial range is
one hour starting at the current minute. Each endpoint includes a date and
time. The app converts the range to UTC and includes events from the start
up to, but excluding, the end.

### Configure the search filters

The available filters allow you to select events according to your equipment, observing conditions and scientific interests.

| Filter | Description | Default |
|---|---|---|
| Dynamic class | Select a broad class or a detailed classification from the LIneA catalog. | All classes |
| Search radius | Search distance around your observing site. | 100 km |
| Maximum stellar magnitude | Faintest stellar Gaia G magnitude accepted. | 15 mag |
| Maximum uncertainty | Maximum spatial uncertainty of the prediction. | 200 km |
| Minimum magnitude drop | Minimum expected decrease in brightness during the occultation. | Any |
| Minimum duration | Minimum event duration, in seconds. | Any |
| Minimum diameter | Minimum diameter of the occulting body. | Any |
| Maximum diameter | Maximum diameter of the occulting body. | Any |
| Night-side only | Restrict the search to night-side events. | Enabled |

After configuring the period and filters, press **SEARCH EVENTS**.

The results will appear in the **List** tab as they become available.

### Search tips

- Adjust the maximum stellar magnitude according to the sensitivity of your observing equipment.
- Increase the search radius if you are willing to travel to observe an event.
- Use the magnitude drop filter to select events with more detectable brightness variations.
- Use the minimum duration filter according to your camera's acquisition capabilities.
- Reduce the maximum uncertainty to prioritize predictions with better-constrained shadow positions.
- Use the diameter filters to focus on objects within a specific size range.

The search radius is not an occultation probability threshold. An event returned by the search is not necessarily observable from your exact location. Check its local circumstances before planning an observation.

## 3. Explore upcoming events

OccultNow provides four main navigation tabs.

### Home

The **Home** screen provides an overview of upcoming stellar occultations.

It highlights the next event and displays:

- Object name and dynamical classification.
- Geocentric date and time.
- Real-time countdown.
- Stellar Gaia G magnitude.
- Maximum occultation duration.
- Active observing location.

The **Next in line** section displays the next three available events.

Tap any event to explore its prediction details.

### List

The **List** screen displays all events matching your search criteria.

For each event, you can quickly check its date and time, object name, stellar magnitude, magnitude drop and duration.

Events can be sorted by:

- Date and time.
- Stellar magnitude.
- Magnitude drop.
- Occultation duration.

Select an event to access its detailed prediction.

### Search

The **Search** screen allows you to change your observing location, select a period and adjust your search filters.

Your previous search configuration is preserved when navigating between screens.

### Your Events

This section is currently under development.

## 4. Explore event details

Select an event from **Home** or **List** to access its prediction details.

Two views are available: **Local** and **Geocentric**.

### Local circumstances

The **Local** view presents the predicted observing circumstances for your active observing site.

| Parameter | Description |
|---|---|
| Event time | Predicted instant of closest approach at your observing site. |
| Occultation probability | Estimated probability of an occultation occurring at your site. |
| Predicted duration | Expected occultation duration at your site, considering the nominal shadow path. |
| Distance to shadow center | Distance between your site and the center of the predicted shadow path. |
| Distance in σ | Distance expressed relative to the combined prediction uncertainty. |
| Star elevation | Angular height of the target star above the horizon. |
| Star azimuth | Direction of the target star. |
| Sun elevation | Angular height of the Sun above or below the horizon. |
| Moon elevation | Angular height of the Moon above or below the horizon. |

These parameters help you evaluate whether an event is suitable for observation from your location.

#### Understanding the occultation probability

The occultation probability estimates the likelihood that the shadow will cross your observing site, considering the predicted shadow position, object size and associated uncertainties.

A site outside the nominal shadow path may still have a non-zero occultation probability.

Similarly, a high occultation probability does not guarantee a positive observation.

#### Understanding the predicted duration

The predicted local duration depends on the position of your observing site relative to the nominal shadow path.

If the site is outside the nominal path, OccultNow displays:

**Site outside the nominal shadow path**

This does not necessarily mean that an occultation is impossible, since the prediction has associated uncertainties.

#### Comparing observing sites

You can change your active observing location to evaluate the local circumstances of the same event at different sites.

The local circumstances are recalculated for the newly selected site without requiring a new event search.

### Geocentric circumstances

The **Geocentric** view provides general information about the occultation prediction, independently of your observing site's position.

Available parameters include:

- Geocentric instant of closest approach.
- Right ascension and declination of the target star.
- Closest approach and position angle.
- Shadow velocity.
- Geocentric distance.
- Stellar Gaia G magnitude.
- Magnitude drop.
- Time and spatial uncertainties.
- Moon separation and illuminated fraction.
- Solar elongation.
- Prediction creation date.
- Ephemeris source and version.

### Open the original prediction

Select **OPEN ON SOLAR SYSTEM PORTAL** to access the original event on the LIneA Solar System Portal.

Use the Portal to explore the prediction map and complement your observation planning.

## 5. Customize OccultNow

Open the application menu to access your preferences.

| Preference | Available options |
|---|---|
| Theme | Dark or light. |
| Time reference | UTC or local time (LT). |
| Date format | DD/MM/YYYY, MM/DD/YYYY or ISO. |
| Time format | 12-hour or 24-hour. |
| Units | Metric or imperial. |

### UTC and local time

OccultNow can display event times in UTC or in the local time of your active observing site.

Note that **Local circumstances** refers to the geometry of the occultation at your observing site, not necessarily to the time zone used to display the event.

Local circumstances can therefore be displayed in either UTC or LT.

## 6. Keep your predictions updated

Stellar occultation predictions may change as new astrometric observations and updated ephemerides become available.

Use **Refresh** to retrieve updated predictions from the Solar System Portal.

The application displays the time of the last successful update, allowing you to check how recent your loaded predictions are.

If an update fails, previously loaded predictions remain available.

## 7. Using OccultNow offline

Once installed and loaded successfully, OccultNow can be reopened without an internet connection.

While offline, you can:

- Access the last successfully loaded list of events.
- Check upcoming event times and countdowns.
- Access your saved observing locations.
- Change application preferences.

An internet connection is required to search for new events, update predictions and retrieve additional event details and trajectories.

Observing locations, preferences and previously loaded predictions are stored in your browser. They are not synchronized between devices.

## Frequently asked questions

### Why are no events displayed?

There may be no predictions matching your selected location, period and filters.

Try increasing the search radius, extending the search period or relaxing the magnitude, duration and uncertainty filters.

### Why is an event listed if my site is outside the shadow path?

The search considers a region around your observing location. Events within that region may not cross your exact position.

Check the local circumstances and occultation probability for your site.

### Why is the predicted duration different in Home and Details?

Home displays the maximum event duration, while the Local view displays the duration expected at your specific observing site.

### Why are some parameters unavailable?

Some predictions may not contain all the information required to calculate local circumstances.

Missing physical or astrometric parameters may prevent the calculation of occultation probability or predicted duration.

### Can I use OccultNow for multiple observatories?

Yes. Register each observatory as a separate observing location and switch between them whenever necessary.

### Does OccultNow generate its own predictions?

No. OccultNow retrieves stellar occultation predictions from the LIneA Solar System Portal and calculates local circumstances using routines adapted from the Portal.

### Does the altitude of my observing site affect the calculations?

Currently, altitude can be registered but is not included in the local circumstances calculations.

### Does OccultNow send event notifications?

Event notifications and personal event management are not currently available.

## Data source and acknowledgements

Stellar occultation predictions are provided by the **LIneA Solar System Portal**.

The local circumstances calculations are based on astronomical routines adapted from the LIneA implementation.

OccultNow provides a complementary interface for accessing predictions and supporting stellar occultation observation planning.

Observers should always check the latest prediction before conducting an observation.

## Hosting the PWA on GitHub Pages

The intended public entry point is `https://chrycho.github.io/occultnow/`.
The Pages workflow publishes only `public/dashboard`. Python continues to serve
the API at `https://occultnow.onrender.com`. Local development and the original
Render URL still use the same origin for the interface and the API.

1. Deploy the updated Python service on Render. If using the existing service,
   you can instead set `FRONTEND_ORIGIN` to `https://chrycho.github.io` in its
   environment. Use the origin without a path or trailing slash. An explicit
   environment variable overrides the default in `wsgi.py`.
2. In the GitHub repository, select **Settings → Pages → Source → GitHub Actions**.
3. Once the changes are on `main`, select **Actions → Publish OccultNow → Run workflow**
   on that branch. Repeat this manual step for each frontend release.
4. Open the Pages URL and install the PWA from there. The previous Render
   installation and its saved sites, settings and searches remain on the old
   origin. Register sites again on Pages.

Opening the dashboard does not wake the API. After inactivity the first
uncached operation waits for a shared `/api/health` check, which never queries
LIneA. The app shows a connection notice during a slow start. Each Pages
release caches its own static files. Close all app tabs and reopen to activate
a downloaded update. If changing domains, update both `config.js` and
`FRONTEND_ORIGIN`.
