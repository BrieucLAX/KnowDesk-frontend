import { useEffect, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { Input } from '../../../shared/components/ui/Input';
import { reportsApi } from '../api/reportsApi';

interface Choice { id: string; title: string }

interface ArticlePickerProps {
  value:    Choice | null;
  onChange: (article: Choice | null) => void;
}

/** « Article corrigé » : l'article choisi, à retirer ou à remplacer par un autre article publié. */
export function ArticlePicker({ value, onChange }: ArticlePickerProps) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Choice[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const q = query.trim();
    setFound(null); setFailed(false);
    if (q.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      reportsApi.searchArticles(q).then(r => { if (current) setFound(r); }, () => { if (current) setFailed(true); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query]);

  if (value) {
    return (
      <div className="field">
        <span className="field-label">Article corrigé</span>
        <div className="article-picker__chosen">
          <FileText size={16} aria-hidden="true" />
          <span className="article-picker__title">{value.title}</span>
          <Button type="button" variant="ghost" size="sm" leftIcon={<X size={16} />} onClick={() => onChange(null)}>Retirer</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="article-picker">
      <Input
        id="corrected-article" label="Article corrigé (facultatif)" placeholder="Rechercher un article publié" autoComplete="off"
        value={query} onChange={e => setQuery(e.target.value)}
        // Entrée cherche, elle n'envoie pas le formulaire.
        onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
      />
      <div role="status" className="article-picker__status">
        {failed ? 'La recherche a échoué. Réessayez dans un instant.' : found?.length === 0 ? 'Aucun article publié ne correspond.' : ''}
      </div>
      {found && found.length > 0 && (
        <ul className="article-picker__list" aria-label="Articles publiés">
          {found.map(a => (
            <li key={a.id}>
              <button type="button" className="article-picker__option" onClick={() => { onChange(a); setQuery(''); }}>{a.title}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
