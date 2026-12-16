import type { ArticleStatus } from '../../articles/types';
export type EditorMode = 'create' | 'edit';

export interface EditorFormState {
  title:       string;
  categoryId:  string;
  content:     string;   // HTML from the rich editor
  status:      ArticleStatus;
  visibility:  'internal' | 'public';
  tags:        string[]; // display_names
}

export interface EditorErrors {
  title?:      string;
  categoryId?: string;
  content?:    string;
}

export type SaveStatus =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'error'
  | 'offline';
