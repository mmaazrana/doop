import type { Catalog } from '..'

export const modePanels: Catalog['modePanels'] = {
  linkTool: 'Conectar camadas',
  flowStart: 'Iniciar fluxo aqui',
  backToEdit: 'Voltar ao modo Edição',
  prototype: 'Protótipo',
  comments: 'Comentários',
  protoHint:
    'Selecione um frame para definir onde o fluxo começa, ou uma camada dentro dele para adicionar interações.',
  playFromFrame: 'Reproduzir deste frame',
  linksOut: { one: '{count} link de saída', other: '{count} links de saída' },
  linksIn: { one: '{count} link de entrada', other: '{count} links de entrada' },
  noLinksOut: 'Nada neste frame leva a outro lugar ainda.',
  noLinksIn: 'Nenhum outro frame leva até aqui.',
  pageFlow: 'Fluxo em {page}',
  startFrame: 'Frame inicial',
  firstFrame: 'Primeiro frame',
  scaling: 'Escala',
  linkCount: { one: '{count} link nesta página', other: '{count} links nesta página' },
  play: 'Reproduzir protótipo',
  commentHint: 'Clique em uma camada, um frame ou no canvas para deixar um comentário.',
}
