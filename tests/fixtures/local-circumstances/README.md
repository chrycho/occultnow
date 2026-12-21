# Referências de circunstâncias locais

Fonte: LIneA TNO, commit `2cc13a21946d4e44753cc9f04b3624d4cb67b566`,
https://github.com/linea-it/tno/tree/2cc13a21946d4e44753cc9f04b3624d4cb67b566/frontend/src/lib/occultation-tracks/__tests__/fixtures

`event.json` é uma cópia de `event.json` original (2020 BX12).
`paths.json` contém somente `datetime`, `diameter`, `central_path_latitude` e
`central_path_longitude` do `paths.json` original, sem mudar suas amostras.
Licença: `../../../public/dashboard/vendor/linea-occultation/LICENSE`.

`reference.json` contém resultados obtidos executando o código original:
`mapOccultationToRawEvent`, `buildNormalizedEvent`, `computeLocalCircumstances`,
`perpendicularDistanceKm` e os ajustes de `handleMapClick` em `Map2DView.js`.
São referências numéricas fixas; os testes não as recalculam com o adaptador.
Incluem o centro da trajetória, um sítio próximo, um ponto abaixo do horizonte,
um sítio mais próximo do limbo e uma variante com offsets astrométricos e erros
de diâmetro. O caso abaixo do horizonte registra os valores numéricos anteriores
à ocultação do popup pela interface do Portal.
