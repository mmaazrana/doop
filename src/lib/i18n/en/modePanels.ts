/** The properties slot in Prototype and Comment mode. */
export const modePanels = {
  backToEdit: 'Back to Edit mode',
  prototype: 'Prototype',
  comments: 'Comments',
  protoHint: 'Select a frame to set where the flow starts, or a layer inside one to add interactions.',
  playFromFrame: 'Play from this frame',
  linksOut: { one: '{count} link out', other: '{count} links out' },
  linksIn: { one: '{count} link in', other: '{count} links in' },
  noLinksOut: 'Nothing in this frame links anywhere yet.',
  noLinksIn: 'No other frame links here.',
  pageFlow: 'Flow on {page}',
  startFrame: 'Starting frame',
  firstFrame: 'First frame',
  scaling: 'Scaling',
  linkCount: { one: '{count} link on this page', other: '{count} links on this page' },
  play: 'Play prototype',
  commentHint: 'Click a layer, a frame or the canvas to leave a comment.',
} as const
