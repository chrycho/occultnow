# Orientações do OccultNow

## Separação de responsabilidades

- Mantenha a estrutura da interface em `public/dashboard/index.html`. Para partes
  dinâmicas e repetidas, use elementos `<template>` e clone seu conteúdo.
- Mantenha apresentação, cores, espaçamento e disposição responsiva em
  `public/dashboard/styles.css`.
- Use JavaScript para estado, dados, cálculos, formatação, preenchimento do DOM e
  ações. Evite construir HTML/SVG em strings, usar `innerHTML` para renderizar
  telas ou misturar marcação com a lógica de negócio.
- Preencha conteúdo dinâmico com `textContent` e propriedades/atributos do DOM.
  Use funções pequenas para preparar os dados e outras para atualizar a interface.
- Preserve os cálculos astronômicos independentes da interface e das consultas
  de rede. Preserve o proxy/API no servidor Python.
- As partes antigas ainda misturam marcação e JavaScript. Ao reorganizá-las,
  migre para templates, mantendo os comportamentos e ajustes visuais existentes.
- Aplique os componentes visuais compartilhados, como `.segmented-control`,
  antes de criar estilos equivalentes específicos de uma página.
- Não é necessário introduzir framework ou etapa de compilação para manter essa
  organização. Verifique os comportamentos afetados e o resultado no navegador.
