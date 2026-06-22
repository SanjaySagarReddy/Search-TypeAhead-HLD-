import React from 'react';

export default function Suggestions({ suggestions, query, meta, onSelect }) {
  const isGlobalTrending = query.trim() === '';

  return (
    <div className="suggestions-dropdown-card">
      {suggestions.length === 0 ? (
        <div className="no-results">No suggestions found</div>
      ) : (
        <ul className="suggestions-items-list">
          {suggestions.map((item, idx) => (
            <li
              key={idx}
              className="suggestion-row"
              onClick={() => onSelect(item.query)}
            >
              <div className="suggestion-left">
                <span className="suggestion-text">{item.query}</span>
              </div>
              <span className="suggestion-score-badge">
                {Number(item.score).toFixed(1)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {(meta.source || meta.node) && (
        <div className="suggestions-debug-footer">
          <div className="debug-tag">
            source: <span className={`source-val ${meta.source === 'cache' ? 'source-cache' : 'source-db'}`}>{meta.source}</span>
          </div>
          <div className="debug-divider">|</div>
          <div className="debug-tag">
            node: <span className="node-val">{meta.node}</span>
          </div>
        </div>
      )}
    </div>
  );
}
