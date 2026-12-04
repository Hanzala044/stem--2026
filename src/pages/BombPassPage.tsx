import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bomb, Plus, Users } from 'lucide-react';
import { StageBombPass } from '../components/games/StageBombPass';
import { createBombRoomToken, evaluateBombPassRun, type BombRunPayload } from '../lib/bombPass';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';
import { isSupabaseConfigured } from '../lib/supabase';

const ROOM_CODE = /^[A-Z0-9]{8}$/;
const SESSION_KEY = 'bomb_pass_practice_room';

interface PracticeRoom {
  code: string;
  id: string;
  name: string;
}

function readRoom(code: string): PracticeRoom | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as PracticeRoom | null;
    return saved?.code === code && ROOM_CODE.test(code) && saved.id && saved.name ? saved : null;
  } catch {
    return null;
  }
}

export function BombPassPage() {
  const [params, setParams] = useSearchParams();
  const invite = params.get('room')?.trim().toUpperCase() ?? '';
  const { team, record } = usePracticeRace();
  const [room, setRoom] = useState(() => readRoom(invite));
  const [name, setName] = useState(() => room?.name ?? '');
  const [code, setCode] = useState(invite);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());

  function enterRoom(roomCode: string) {
    if (!isSupabaseConfigured || !ROOM_CODE.test(roomCode) || !name.trim()) return;
    const next = { code: roomCode, id: createBombRoomToken(), name: name.trim() };
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      // The room can still be joined with storage disabled.
    }
    setRoom(next);
    setParams({ room: roomCode });
  }

  function leaveRoom() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // The current room is also cleared from React state.
    }
    setRoom(null);
    setCode('');
    setParams({}, { replace: true });
  }

  function joinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    enterRoom(code);
  }

  if (room) {
    return (
      <StageBombPass
        key={room.code}
        team={{ ...team, id: room.id, team_name: room.name }}
        roomId={`practice-${room.code}`}
        practiceCode={room.code}
        clockFormatted="Practice"
        onLeave={leaveRoom}
        muted={muted}
        onToggleMute={() => {
          soundEngine.setMuted(!muted);
          setMuted(!muted);
        }}
        submitting={false}
        onSubmit={async (answer) => {
          const run = answer.bomb_run as BombRunPayload | undefined;
          if (!run?.completed) return { ok: false, error: 'Complete the Bomb Pass match first.' };
          const points = evaluateBombPassRun(run);
          const saved = record('bomb_pass', points, 'Bomb Pass Arena');
          return { ok: true, is_correct: true, points_delta: saved };
        }}
      />
    );
  }

  return (
    <main className="bomb-pass bp-room-page">
      <section className="bp-room-card" aria-labelledby="bp-room-title">
        <Link to="/testing" className="bp-room-back">Back to game bench</Link>
        <span className="bp-brand-icon"><Bomb size={24} aria-hidden="true" /></span>
        <div>
          <h1 id="bp-room-title">Bomb Pass</h1>
          <p>Play with another team on their own device. The last team standing wins.</p>
        </div>
        <form onSubmit={joinRoom} className="bp-room-form">
          <label htmlFor="bp-team-name">Team name</label>
          <input
            id="bp-team-name"
            maxLength={28}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={team.team_name}
          />
          <button
            type="button"
            className="bp-primary"
            disabled={!isSupabaseConfigured || !name.trim()}
            onClick={() => enterRoom(createBombRoomToken(4).toUpperCase())}
          >
            <Plus size={18} /> Create room
          </button>
          <div className="bp-room-divider">or join a room</div>
          <label htmlFor="bp-room-code">Room code</label>
          <input
            id="bp-room-code"
            maxLength={8}
            pattern="[A-Za-z0-9]{8}"
            required
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="8-character code"
          />
          <button type="submit" className="bp-secondary" disabled={!isSupabaseConfigured || !name.trim() || !ROOM_CODE.test(code)}>
            <Users size={18} /> Join room
          </button>
        </form>
        {!isSupabaseConfigured && <p role="status">Multiplayer is unavailable until Supabase is configured.</p>}
      </section>
    </main>
  );
}
