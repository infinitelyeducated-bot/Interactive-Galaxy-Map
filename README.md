# Universe Explorer • Printable flight archive

[Download the complete spacecraft ZIP](https://interactive-galaxy-map.infinitelyeducated.workers.dev/Universe-Spacecraft.zip) · 108 kits · 123 configurations · 983 archived launches. Print the fit samples first. These are original display approximations, checked digitally and awaiting physical test prints. The ZIP contains assembly plates and a stage list for each craft.



See the hardware notes below for the fourteen main families. Thanks to the people who designed, built, tested, launched and documented these vehicles. The comparisons cover selected dimensions and staging. Unverified individual assignments have been omitted.

Archive inputs come from Universe Explorer's history15 and vehicles15 catalogs. Thanks to [Jonathan McDowell and GCAT](https://planet4589.org/space/gcat/) for launch records, [The Space Devs](https://thespacedevs.com/) for Launch Library identifiers and the mission sources linked in the metadata. Preserve source attribution including [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) where applicable. The catalog was regrouped, scaled and adapted for printing. Mission footage remains with the respective publishers. Original meshes built with [Manifold](https://github.com/elalish/manifold), NumPy and Pillow. No commercial model files or map texture assets are included.


# Flight hardware • reference checks and acknowledgements

This comparison covers the fourteen named vehicle families in the map’s ROCKETS list and the vehicle components in its review viewer. It checks selected reference dimensions and stage layouts against published hardware, not individual STL meshes or fit. A simulation mesh can overlap the next stage to hide a seam. Measure between separation planes for assembled height. Do not add protruding engine bells twice.

## Three detailed stacks

**Saturn V and Apollo** — The [NASA AS-503 manual, §I](https://ntrs.nasa.gov/api/citations/19750063889/downloads/19750063889.pdf#page=13) gives these approximate metric equivalents. Diameters exclude fins.

| Unit | Map overlay length × diameter, m | Manual length × diameter, m | Engines |
|---|---|---|---|
| S-IC | 42 × 10 | 42.06 × 10.06 | Five F-1 |
| S-II | 24.87 × 10 | 24.84 × 10.06 | Five J-2 |
| S-IVB | 18.77 × 6.6 | 18.07 × 6.61 | One J-2 |

Allow another 0.91 m for the instrument unit above S-IVB. The overlay’s third stage is long if treated as the bare stage. The full stack with escape tower was about 110.6 m. [NASA’s Apollo 12 hardware notes](https://www.nasa.gov/wp-content/uploads/2024/10/apollo-12-comic-book-print-res.pdf#page=13) give roughly 10.1 m for the combined command and service modules, shorter than the 10.9 m display envelope. Keep the command capsule separable from the service module.

Thanks to NASA Marshall’s Saturn team led by [Wernher von Braun](https://science.nasa.gov/earth/earth-observatory/wernher-von-braun/), Boeing for S-IC, North American Rockwell for S-II and the CSM, Douglas/McDonnell Douglas for S-IVB, Rocketdyne for propulsion and IBM for the instrument unit. See the [Apollo 12 flight manual](https://www.nasa.gov/wp-content/uploads/static/history/afj/ap12fj/pdf/a12_sa507-flightmanual.pdf#page=11).

**Falcon 9 and Dragon** — [SpaceX](https://new.spacex.com/vehicles/falcon-9) lists a 70 m stack with 3.7 m core, nine first-stage Merlins and one vacuum engine. The map’s 65.7 m crew configuration has a different nose. Do not stretch it to the fairing height. [SpaceX Dragon](https://www.spacex.com/vehicles/dragon) is 8.1 m high and 4 m across including the detachable trunk. The map’s 4.5 m review part represents just the capsule. The two rocket overlay envelopes overlap by 2.6 m.

**Super Heavy and Starship** — The early [FAA comparison](https://www.faa.gov/media/88766#page=14) gives nominal lengths of 71 and 50 m with a common 9 m diameter, close to the map’s Flight 5 total of 121.3 m. The FAA table includes environmental planning cases. Use the [SpaceX flight configuration](https://www.spacex.com/vehicles/starship/Starship) with 33 booster engines for this era, not the table’s 37. The launch tower is ground equipment. Thanks to SpaceX’s vehicle, engine, recovery and launch teams for these families.

## Other map families

| Vehicle | Reference check and credits |
|---|---|
| R-7 / Soyuz-U | Four tapered boosters surround the center stage. Upper stages and crew escape systems vary. Credit [Sergei Korolev and the Soviet development team](https://www.nasa.gov/history/sputnik/korolev.html). [ESA’s Soyuz photographs](https://blogs.esa.int/gaia/2013/09/24/356/) show a later variant. |
| Juno I | Preserve the slim Redstone-derived body and clustered upper stages. [NASA’s Explorer history](https://science.nasa.gov/mission/explorer-1/about/) credits von Braun’s Army Ballistic Missile Agency team and William Pickering’s JPL team. James Van Allen led the science experiment. |
| Proton | The six peripheral first-stage tanks belong to one stage. [Khrunichev’s later Proton](https://spaceflightnow.com/2023/02/09/russian-weather-satellite-deployed-in-geostationary-orbit/) also uses six main engines. Upper hardware varies. |
| Titan IIIE | [NASA’s Voyager report](https://www.nasa.gov/wp-content/uploads/2025/06/tc-6-voyager-flight-data-report-1976.pdf#page=21) identifies the two solid motors as stage zero, preceding core stages I and II and Centaur. Credit the Air Force Titan and NASA Lewis Centaur teams. |
| Space Shuttle | [NASA’s configuration drawing](https://ntrs.nasa.gov/api/citations/19810015593/downloads/19810015593.pdf#page=59) gives about 56.1 m overall, close to the map’s 56 m. Both boosters separate before the external tank. Credit NASA’s Shuttle program and industrial partners. |
| Atlas V 551 | [United Launch Alliance’s exploded view](https://www.ulalaunch.com/docs/default-source/news-items/av_muos2_mob.pdf#page=4) confirms five solid boosters, 5 m class fairing and single-engine Centaur. Match the asymmetric placement to the mission. |
| Long March 5B | [CNSA](https://www.cnsa.gov.cn/english/n6465652/n6465653/c6809587/content.html) gives about 53.7 m versus 53.66 m in the map. Four boosters surround a 5 m core. Credit the [China Academy of Launch Vehicle Technology](https://english.www.gov.cn/news/topnews/202207/25/content_WS62ddcffbc6d02e533532e6d7.html). |
| Ariane 5 ECA | [ESA](https://www.esa.int/ga/articles/about-us/directorates/space-transportation/ariane/ariane-5-eca) gives up to 53 m. Two solid boosters flank the cryogenic core. Credit ESA, ArianeGroup and Arianespace teams. |
| SLS Block 1 | [NASA Artemis I guide](https://www.nasa.gov/wp-content/uploads/2023/05/artemis-i-reference-guide-inter.pdf#page=28) gives 98.3 m overall and 64.6 m core versus the map’s rounded 98 and 65 m. Four RS-25 engines and two five-segment boosters. Credit NASA, Boeing, Aerojet Rocketdyne, Northrop Grumman, ULA and the Orion teams at Lockheed Martin and ESA. |
| Falcon Heavy | [SpaceX](https://new.spacex.com/vehicles/falcon-heavy) confirms 70 m by 12.2 m, 27 first-stage engines and one upper-stage engine. The side boosters separate from the center core. |

These acknowledgements concern the real vehicles. The organizations and individuals cited have not certified the printable interpretations. Reference links credit factual research and confer no rights to logos, imagery or third-party artwork.

## Printing a complete kit

Extract the archive and open **Start here.html** to check off each physical copy. Every ship includes a PRINT LIST.txt and a Parts and dependencies.csv. The Unique parts.csv index maps 392 body geometries and nine link types to their kits.
