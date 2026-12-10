// The text you type in a field is --text-field (16 below 600 px so iOS Safari does not zoom); every other label in the kit is --text-control
// (14 at every width): 16 is only for long text people read (ui-standards 1.3, 1.5). Each field also takes its padding from the field tokens
// (--size-field-*-padding-block, 5 / 7 / 9 and 9 on a phone), so a 24 line on a phone moves no height.
import { describe, expect, it } from 'vitest';
import { declarations, moduleCss } from './testing/moduleCss.ts';

const FIELD_PARTS = ['family', 'weight', 'lh', 'tracking'] as const;
const read = {
  TextField: () => moduleCss(new URL('./TextField/TextField.module.css', import.meta.url)),
  TextArea: () => moduleCss(new URL('./TextArea/TextArea.module.css', import.meta.url)),
  SearchField: () => moduleCss(new URL('./SearchField/SearchField.module.css', import.meta.url)),
  NumberField: () => moduleCss(new URL('./NumberField/NumberField.module.css', import.meta.url)),
  ComboBox: () => moduleCss(new URL('./ComboBox/ComboBox.module.css', import.meta.url)),
  DateInput: () => moduleCss(new URL('./DateInput/DateInput.module.css', import.meta.url)),
  Button: () => moduleCss(new URL('./Button/Button.module.css', import.meta.url)),
  Select: () => moduleCss(new URL('./Select/Select.module.css', import.meta.url)),
  Menu: () => moduleCss(new URL('./Menu/Menu.module.css', import.meta.url)),
  FilterSelect: () => moduleCss(new URL('./FilterSelect/FilterSelect.module.css', import.meta.url)),
  PeriodPicker: () => moduleCss(new URL('./PeriodPicker/PeriodPicker.module.css', import.meta.url)),
};

// [component, the selectors that style typed text: the first is the default size, the others a smaller one]
const FIELDS: [keyof typeof read, string[]][] = [
  ['TextField', ['.input', '.input[data-size="sm"]']],
  ['TextArea', ['.textarea']],
  ['SearchField', ['.input']],
  ['NumberField', ['.input', '.control[data-size="sm"] .input']],
  ['ComboBox', ['.input', '.control[data-size="sm"] .input']],
  ['DateInput', ['.input', '.input[data-size="sm"]']],
];

describe('typed text uses --text-field', () => {
  it.each(FIELDS)('%s: the typed text is --text-field, never --text-control', async (name, selectors) => {
    const css = await read[name]();
    const typed = declarations(css, selectors[0] as string).join('\n');
    expect(typed).toMatch(/font-size:\s*var\(--text-field\);/);
    for (const part of FIELD_PARTS) expect(typed).toContain(`var(--text-field-${part})`);
    expect(typed).not.toMatch(/--text-control/);
  });

  it.each(FIELDS)('%s: the padding is the field padding token, not the control one, so the height is the size token at every width', async (name, selectors) => {
    const css = await read[name]();
    for (const selector of selectors) {
      const rule = declarations(css, selector).join('\n');
      if (!/padding-block/.test(rule)) continue;
      expect(rule).toMatch(/padding-block:\s*var\(--size-field-(?:sm|md|lg)-padding-block\);/);
      expect(rule).not.toMatch(/--size-control-[\w-]+-padding-block/);
    }
  });

  it("NumberField's unit and ComboBox's options and empty line are control text, not typed text", async () => {
    expect(declarations(await read.NumberField(), '.unit').join()).toMatch(/font-size:\s*var\(--text-control\);/);
    const combo = await read.ComboBox();
    for (const selector of ['.option', '.empty']) {
      const rule = declarations(combo, selector).join();
      expect(rule).toMatch(/font-size:\s*var\(--text-control\);/);
      expect(rule).not.toMatch(/--text-field/);
    }
  });
});

describe('controls keep --text-control', () => {
  it.each(['Button', 'Select', 'Menu', 'FilterSelect', 'PeriodPicker'] as const)('%s does not use --text-field', async (name) => {
    const css = await read[name]();
    expect(css).toMatch(/var\(--text-control\)/);
    expect(css).not.toMatch(/--text-field/);
  });
});
