// The draft's editor, the one part of the record screen that loads on its own: only an author with a draft needs it, and it
// is the heaviest part (the form shell, the fields, the dialogs). The record's loader calls `loadEditor` when it finds a
// draft, so the code is there when the page renders and the Suspense fallback never shows.
import { lazy } from 'react';

export const loadEditor = () => import('../editor/Editor.tsx');

export const Editor = lazy(() => loadEditor().then((module) => ({ default: module.Editor })));
