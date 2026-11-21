// jsdom ships no types and @types/jsdom is not a dependency. This declares the small part the tests use.
declare module 'jsdom' {
  export interface JSDOMOptions {
    url?: string;
    /** Gives the window `requestAnimationFrame` and `cancelAnimationFrame`, among what a page that draws has. */
    pretendToBeVisual?: boolean;
  }

  export class JSDOM {
    constructor(html?: string, options?: JSDOMOptions);
    readonly window: Window & typeof globalThis;
  }
}
