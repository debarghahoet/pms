// The people picker every workspace form uses (docs/dev/workspace-ui.md): a labelled ComboBox that searches the
// organisation's active people (API-341) as the person types, and hands back the chosen person's id and name.
// It reads nothing until it is used, waits for a pause in the typing before each search, and its box never changes
// size: the indicator turns in the chevron's place, and the list is a popover.
import type { WsPerson } from '@pms/contracts/api';
import { ComboBox, type ComboBoxItem, type ComboBoxProps } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PERSON_PICKER } from './copy.ts';
import { personSearchQuery, SEARCH_TEXT_MAX } from './personSearch.ts';
import { useWorkspace } from './workspace.ts';

/** How long the typing must pause before a search is sent. */
export const PERSON_SEARCH_DELAY_MS = 250;

/** The chosen person: what a form keeps and sends, and what it shows again when it reopens. */
export interface PickedPerson {
  id: string;
  displayName: string;
}

export interface PersonPickerProps extends Pick<ComboBoxProps, 'description' | 'errorMessage' | 'isRequired' | 'autoFocus' | 'size' | 'className' | 'ref'> {
  /** The field's visible label: who this person is to the thing being made ("Owner", "Reviewer"). */
  label: string;
  /** The chosen person, or null for none. Controlled: keep it in the form's state. */
  value: PickedPerson | null;
  /** Called with the chosen person, or null when the field is emptied. */
  onChange: (person: PickedPerson | null) => void;
  /** People never offered: the signed-in person where they can't choose themselves, or those already chosen. */
  excludeIds?: readonly string[];
  placeholder?: string;
}

/** A person's second line in the list: their designation and department, whichever they have. */
function detail(person: WsPerson): string {
  return [person.designation, person.department?.name].filter((part): part is string => part !== null && part !== undefined && part !== '').join(' · ');
}

function toItem(person: WsPerson): ComboBoxItem {
  const description = detail(person);
  return description === '' ? { id: person.id, label: person.displayName } : { id: person.id, label: person.displayName, description };
}

/**
 * Picks one active person. The list opens with the first people by name and narrows as the person types (the start
 * of any word of a name, or of a work address). The chosen person stays in the list whatever the search returns, so
 * the field keeps showing their name.
 */
export function PersonPicker(props: PersonPickerProps): ReactNode {
  const { label, value, onChange, excludeIds, placeholder = PERSON_PICKER.placeholder, ...field } = props;
  const { api } = useWorkspace();
  const [used, setUsed] = useState(false); // nothing is read for a picker nobody touches
  const [text, setText] = useState(value?.displayName ?? '');
  const [term, setTerm] = useState('');

  // A form may choose someone for the person once it has read who (the one-on-one's default is the manager): the box
  // then starts again showing that name, which the library does not write for a choice made from outside. A choice made
  // in the field is the library's own, and is left alone.
  const chosenId = value?.id;
  const chosenName = value?.displayName;
  const fromField = useRef(false);
  const [seed, setSeed] = useState(0);
  useEffect(() => {
    if (fromField.current) {
      fromField.current = false;
      return;
    }
    if (chosenName !== undefined && text === '') setSeed((n) => n + 1);
    // only a change of the chosen person is looked at; the text is what it was then
  }, [chosenId]);

  // The text that names the choice is not a search: choosing writes the name into the input, and the list a person
  // reopens then is the one they chose from.
  const showsChoice = value !== null && text === value.displayName;
  const wanted = showsChoice ? term : text.trim().slice(0, SEARCH_TEXT_MAX);
  useEffect(() => {
    if (wanted === term) return undefined;
    const timer = setTimeout(() => setTerm(wanted), PERSON_SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [wanted, term]);

  const search = useQuery({ ...personSearchQuery(api, term), enabled: used });

  const items = useMemo(() => {
    const excluded = new Set(excludeIds ?? []);
    const found = (search.isError ? [] : (search.data ?? [])).filter((person) => !excluded.has(person.id)).map(toItem);
    // the choice is always there: the input takes its words from the list, and would empty on blur without it
    return value === null || found.some((item) => item.id === value.id) ? found : [{ id: value.id, label: value.displayName }, ...found];
  }, [search.data, search.isError, excludeIds, value]);

  return (
    <ComboBox
      {...field}
      key={seed}
      {...(chosenName === undefined ? {} : { defaultInputValue: chosenName })}
      label={label}
      placeholder={placeholder}
      items={items}
      filtering="remote"
      selectedKey={value?.id ?? null}
      onSelectionChange={(id) => {
        if (id === null) onChange(null);
        else if (id !== value?.id) {
          fromField.current = true;
          onChange({ id, displayName: items.find((item) => item.id === id)?.label ?? '' });
        }
      }}
      onInputChange={(next) => {
        setUsed(true);
        setText(next);
      }}
      onFocus={() => setUsed(true)}
      isLoading={used && (search.isFetching || wanted !== term)}
      loadingText={PERSON_PICKER.searching}
      emptyText={search.isError ? PERSON_PICKER.failed : PERSON_PICKER.none}
    />
  );
}
