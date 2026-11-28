import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { studioApi } from '../../api/studio.js';
import { Avatar } from './Avatar.jsx';

export function NewChatPicker({ onSelectConversation }) {
  const [queryText, setQueryText] = useState('');
  const [peers, setPeers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openingId, setOpeningId] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    studioApi
      .getDiscover({ q: queryText, filter: 'top' })
      .then((res) => {
        if (active) setPeers(res.peers || []);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load peers.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [queryText]);

  const handleSelect = async (peerId) => {
    setOpeningId(peerId);
    setError('');
    try {
      const res = await studioApi.openDm(peerId);
      onSelectConversation?.(res.conversation);
    } catch (err) {
      setError(err.message || 'Could not start chat.');
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-full bg-[#09090B] border border-white/[0.08] focus-within:border-[#6366F1]/70 px-3.5 min-h-[42px] transition-colors">
        <Search className="h-4 w-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
        <input
          type="search"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Search students by name or skill…"
          aria-label="Search students for direct message"
          className="flex-1 min-w-0 bg-transparent text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
        />
      </div>

      {error && <p className="text-xs text-[#F87171]">{error}</p>}

      {loading ? (
        <p className="text-xs text-[#A1A1AA] py-4 text-center">Loading peers…</p>
      ) : peers.length === 0 ? (
        <p className="text-xs text-[#A1A1AA] py-4 text-center">
          No peers available matching your search.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {peers.slice(0, 10).map((peer) => (
            <li key={peer.id}>
              <button
                type="button"
                disabled={openingId === peer.id}
                onClick={() => handleSelect(peer.id)}
                className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-[#18181B] border border-white/[0.08] hover:border-white/[0.16] active:scale-[0.99] text-left transition duration-150 cursor-pointer disabled:opacity-60"
              >
                <Avatar
                  name={peer.fullName}
                  src={peer.avatarUrl}
                  online={peer.isOnline}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#FAFAFA] truncate">
                    {peer.fullName}
                  </p>
                  <p className="text-xs text-[#A1A1AA] truncate">
                    {[peer.college, peer.city].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#818CF8] shrink-0">
                  {openingId === peer.id ? 'Opening…' : 'Chat'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
