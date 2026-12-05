// Types for subset-font 2.10.0, which ships none: only the options design/build_fonts.ts uses.
declare module 'subset-font' {
  type Axis = number | { min: number; max: number; default?: number };
  interface Options {
    targetFormat?: 'sfnt' | 'woff' | 'woff2';
    /** Pins an axis (a number) or narrows it; axes left out are kept as they are. */
    variationAxes?: Record<string, Axis>;
    /** OpenType feature tags to keep; all are kept when this is left out. */
    keepFeatures?: string[];
  }
  export default function subsetFont(buffer: Buffer, text: string, options?: Options): Promise<Buffer>;
}
