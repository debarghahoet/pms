// Tests only: import this for its effect, first, in a happy-dom test file. index.ts never imports it.
//
// happy-dom's `document` isn't an instance of its window's `Document`, so React Aria's isFocusWithin
// is always false there, and useDialog (and other overlays) take focus back from an autoFocus
// element after keyboard input. A browser's document passes that check; this makes happy-dom's
// pass it too, by node type, and changes nothing else.
Object.defineProperty(window.Document, Symbol.hasInstance, {
  configurable: true,
  value: (v: unknown) => typeof v === 'object' && v !== null && (v as { nodeType?: unknown }).nodeType === 9,
});

export {};
