import React, { useState, useEffect, useRef } from 'react';
import Suggestions from './Suggestions';

export default function SearchBox() {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [meta, setMeta] = useState({ source: '', node: '' });
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const mode = debouncedQuery.length < 3 ? 'trending' : 'basic';

  // Debounce the prefix: wait 200ms after last keystroke before updates
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(query);
    }, 200);

    return () => {
      clearTimeout(handler);
    };
  }, [query]);

  // Fetch suggestions when debounced query prefix or ranking mode changes
  useEffect(() => {
    let active = true;

    async function fetchSuggestions() {
      try {
        const trimmed = debouncedQuery.toLowerCase().trim();
        const res = await fetch(`http://localhost:3001/suggest?q=${encodeURIComponent(trimmed)}&mode=${mode}`);
        if (!res.ok) throw new Error('API server returned error');
        const data = await res.json();
        
        if (active) {
          setSuggestions(data.suggestions || []);
          setMeta({ source: data.source, node: data.node });
        }
      } catch (err) {
        console.error('Error fetching suggestions:', err);
      }
    }

    fetchSuggestions();

    return () => {
      active = false;
    };
  }, [debouncedQuery, mode]);

  // Handle clicking outside the dropdown list to close it
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectSuggestion = async (selectedQuery) => {
    setQuery(selectedQuery);
    setIsOpen(false);

    try {
      const res = await fetch('http://localhost:3001/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: selectedQuery }),
      });
      if (!res.ok) {
        const errData = await res.json();
        console.error('Failed to log search event:', errData.error);
      }
    } catch (err) {
      console.error('Failed to send POST /search:', err);
    }
  };

  const handleInputChange = (e) => {
    setQuery(e.target.value);
    setIsOpen(true);
  };

  return (
    <div className="search-box-wrapper" ref={dropdownRef}>
      <div className="input-group">
        <input
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          placeholder="Search queries (e.g. apple, javascript, database)..."
          className="search-input"
        />
        {query && (
          <button className="clear-button" onClick={() => setQuery('')} title="Clear text">
            ✕
          </button>
        )}
      </div>

      {isOpen && (
        <Suggestions
          suggestions={suggestions}
          query={debouncedQuery}
          meta={meta}
          onSelect={handleSelectSuggestion}
        />
      )}
    </div>
  );
}
