
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  Music2,
  Search,
  MonitorPlay,
  Radio,
  AlertCircle,
  Clock,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  Repeat1,
  Shuffle,
  Sparkles
} from 'lucide-react';

import { activeLine, parseLrc } from './lrc';

type Track = {
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  positionMs: number;
  paused: boolean;
  repeatMode: number;
  shuffle: boolean;
  smartShuffle: boolean;
};

type Video = {
  id: string;
  title: string;
  channel: string;
  url: string;
  thumbnail: string;
};

type VideoStatus = {
  status: string;
  message: string;
};

declare global {
  interface Window {
    YT?: {
      Player: new (element: HTMLElement, options: any) => any;
    };
    onYouTubeIframeAPIReady?: () => void;
    companion?: {
      onTrack: (callback: (track: Track) => void) => () => void;
      onVideo: (callback: (video: Video) => void) => () => void;
      onVideoStatus: (callback: (status: VideoStatus) => void) => () => void;
      sendCommand: (command: any) => void;
    };
    __lastTrackAt?: number;
  }
}

let youtubeApiPromise: Promise<any> | null = null;

function loadYoutubeApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');

    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;

    window.onYouTubeIframeAPIReady = () => {
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('API do YouTube indisponível.'));
      }
    };

    script.onerror = () => {
      youtubeApiPromise = null;
      reject(new Error('Não foi possível carregar a API do YouTube.'));
    };

    document.head.appendChild(script);
  });

  return youtubeApiPromise;
}

const blank: Track = {
  title: 'Aguardando Spotify',
  artist: 'Conecte a extensão Spicetify',
  album: '',
  durationMs: 0,
  positionMs: 0,
  paused: true,
  repeatMode: 0,
  shuffle: false,
  smartShuffle: false
};

function YoutubePlayer({
  video,
  track,
  trackKey,
  offsetSeconds
}: {
  video: Video;
  track: Track;
  trackKey: string;
  offsetSeconds: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let mountElement: HTMLDivElement | null = null;

    setReady(false);
    setError(false);

    loadYoutubeApi()
      .then(YT => {
        if (cancelled || !containerRef.current) return;

        mountElement = document.createElement('div');
        mountElement.className = 'youtubeMount';

        containerRef.current.replaceChildren(mountElement);

        const player = new YT.Player(mountElement, {
          width: '100%',
          height: '100%',
          videoId: video.id,
          playerVars: {
            autoplay: 0,
            controls: 1,
            playsinline: 1,
            rel: 0
          },
          events: {
            onReady: () => {
              if (!cancelled) setReady(true);
            },
            onError: (event: any) => {
              console.error('[YouTube Player] Erro:', event.data);
              if (!cancelled) setError(true);
            }
          }
        });

        playerRef.current = player;
      })
      .catch(error => {
        console.error('[YouTube Player]', error);
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;

      const player = playerRef.current;
      playerRef.current = null;

      try {
        player?.destroy();
      } catch (error) {
        console.warn('[YouTube Player] Erro ao destruir player:', error);
      }

      if (containerRef.current) {
        containerRef.current.replaceChildren();
      }

      mountElement = null;
    };
  }, [video.id]);

  useEffect(() => {
    if (!ready || !playerRef.current) return;

    const player = playerRef.current;
    const videoPosition = Math.max(
      0,
      track.positionMs / 1000 + offsetSeconds
    );

    try {
      player.mute();

      player.loadVideoById({
        videoId: video.id,
        startSeconds: videoPosition
      });

      if (track.paused) {
        player.pauseVideo();
      } else {
        player.playVideo();
      }
    } catch (error) {
      console.error('[YouTube Player] Erro ao sincronizar:', error);
    }
  }, [ready, video.id, trackKey, offsetSeconds]);

  useEffect(() => {
    if (!ready || !playerRef.current) return;

    try {
      if (track.paused) {
        playerRef.current.pauseVideo();
      } else {
        playerRef.current.playVideo();
      }
    } catch (error) {
      console.error('[YouTube Player] Erro no controle:', error);
    }
  }, [track.paused, ready]);

  if (error) {
    return (
      <div className="videoEmpty">
        <AlertCircle size={32} />
        <b>Não foi possível reproduzir este vídeo</b>
        <span>Talvez o YouTube não permita a incorporação.</span>
        <a href={video.url} target="_blank" rel="noreferrer">
          Abrir no YouTube
        </a>
      </div>
    );
  }

  return <div className="video" ref={containerRef} />;
}

function formatTime(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return minutes + ':' + String(seconds).padStart(2, '0');
}

export default function App() {
  const [track, setTrack] = useState<Track>(blank);
  const [lyrics, setLyrics] = useState('');
  const [status, setStatus] = useState('Aguardando uma faixa');
  const [video, setVideo] = useState<Video | null>(null);

  const [videoStatus, setVideoStatus] = useState<VideoStatus>({
    status: 'info',
    message: 'Aguardando uma faixa do Spotify...'
  });

  const [offsets, setOffsets] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('videoLyricsOffsets') || '{}');
    } catch {
      return {};
    }
  });

  const [offsetInput, setOffsetInput] = useState('0');
  const [offset, setOffset] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const [seekDraft, setSeekDraft] = useState<number | null>(null);

  const lastTrackKey = useRef('');

  const trackKey = track.artist + '::' + track.title;

  useEffect(() => {
    const savedOffset = offsets[trackKey] ?? 0;
    setOffset(savedOffset);
    setOffsetInput(String(savedOffset));
  }, [trackKey, offsets]);

  useEffect(() => {
    localStorage.setItem('videoLyricsOffsets', JSON.stringify(offsets));
  }, [offsets]);

  useEffect(() => {
    const companion = window.companion;

    const removeTrack = companion?.onTrack((t: Track) => {
      const newKey = t.artist + '::' + t.title;

      window.__lastTrackAt = Date.now();

      if (newKey !== lastTrackKey.current) {
        lastTrackKey.current = newKey;
        setVideo(null);
        setSeekDraft(null);

        setVideoStatus({
          status: 'loading',
          message: 'Aguardando pesquisa do videoclipe...'
        });
      }

      setTrack({
        ...t,
        shuffle: Boolean(t.shuffle),
        smartShuffle: Boolean(t.smartShuffle)
      });
    });

    const removeVideo = companion?.onVideo(setVideo);
    const removeVideoStatus = companion?.onVideoStatus(setVideoStatus);

    return () => {
      removeTrack?.();
      removeVideo?.();
      removeVideoStatus?.();
    };
  }, []);

  useEffect(() => {
    if (!track.title || track.title === 'Aguardando Spotify') return;

    let alive = true;

    setStatus('Buscando letra sincronizada...');

    fetch(
      `https://lrclib.net/api/get?track_name=${encodeURIComponent(track.title)}&artist_name=${encodeURIComponent(track.artist)}`
    )
      .then(response => {
        if (!response.ok) throw new Error('Letra não encontrada');
        return response.json();
      })
      .then(data => {
        if (!alive) return;

        setLyrics(data.syncedLyrics || data.plainLyrics || '');

        setStatus(
          data.syncedLyrics
            ? 'Letra sincronizada encontrada'
            : data.plainLyrics
              ? 'Letra sem timestamps'
              : 'Nenhuma letra disponível'
        );
      })
      .catch(() => {
        if (!alive) return;
        setLyrics('');
        setStatus('Não foi possível encontrar a letra.');
      });

    return () => {
      alive = false;
    };
  }, [track.title, track.artist]);

  const lines = useMemo(() => parseLrc(lyrics), [lyrics]);

  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const receivedAt = window.__lastTrackAt || clock;

  const position =
    track.positionMs / 1000 +
    (track.paused ? 0 : Math.max(0, (clock - receivedAt) / 1000));

  const current = activeLine(lines, Math.max(0, position));
  const displayedPosition = seekDraft ?? position * 1000;
  const videoPosition = Math.max(0, position + offset);

  const sendCommand = (command: any) => {
    window.companion?.sendCommand(command);
  };

  const togglePlay = () => {
    sendCommand({ type: track.paused ? 'play' : 'pause' });
  };

  const seekToPosition = () => {
    if (seekDraft === null) return;

    sendCommand({
      type: 'seek',
      position: seekDraft
    });

    setSeekDraft(null);
  };

  const setRepeatMode = (mode: number) => {
    sendCommand({ type: 'repeat', mode });
  };

  const cycleRepeat = () => {
    const nextMode = track.repeatMode === 0
      ? 1
      : track.repeatMode === 1
        ? 2
        : 0;

    setRepeatMode(nextMode);
  };

  const toggleShuffle = () => {
    sendCommand({
      type: 'shuffle',
      state: !track.shuffle
    });
  };

  const toggleSmartShuffle = () => {
    sendCommand({
      type: 'smartShuffle',
      state: !track.smartShuffle
    });
  };

  const updateOffset = (value: string) => {
    setOffsetInput(value);

    if (value.trim() === '') return;

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;

    setOffset(parsed);

    setOffsets(previous => ({
      ...previous,
      [trackKey]: parsed
    }));
  };

  const searchYoutube = () => {
    const query = `${track.title} ${track.artist} official music video`;

    window.open(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      '_blank',
      'noopener'
    );
  };

  const repeatLabel =
    track.repeatMode === 1
      ? 'Repetição da playlist'
      : track.repeatMode === 2
        ? 'Repetição da faixa'
        : 'Repetição desligada';

  return (
    <main className="shell">
      <header className="appHeader">
        <div className="brand">
          <div className="brandIcon">
            <img src="/spotisync-icon.png" alt="SpotiSync" />
          </div>
          <div>
            <b>SPOTISYNC</b>
            <small>MUSIC VIDEO & LYRICS</small>
          </div>
        </div>

        <div className="connection">
          <span className="dot" />
          LOCAL COMPANION
        </div>
      </header>

      <section className="trackbar">
        <div className="cover">
          <Music2 size={25} />
        </div>

        <div className="trackmeta">
          <b>{track.title}</b>
          <span>
            {track.artist}
            {track.album ? ` · ${track.album}` : ''}
          </span>
        </div>

        <div className="playing">
          <Radio size={15} />
          {track.paused ? 'PAUSADO' : 'REPRODUZINDO'}
        </div>
      </section>

      <section className="content">
        <div className="leftColumn">
          <section className="videoPanel">
            <div className="sectionTitle">
              <span>
                <MonitorPlay size={17} />
                VIDEOCLIP
              </span>

              <button className="subtle" onClick={searchYoutube}>
                <Search size={14} />
                Pesquisar vídeo
              </button>
            </div>

            {video ? (
              <>
                <YoutubePlayer
                  video={video}
                  track={track}
                  trackKey={trackKey}
                  offsetSeconds={offset}
                />

                <div className="videoInfo">
                  <b>{video.title}</b>
                  {video.channel && <span>{video.channel}</span>}
                </div>
              </>
            ) : (
              <div className="videoEmpty">
                <MonitorPlay size={42} />
                <b>
                  {videoStatus.status === 'loading'
                    ? 'Procurando videoclipe...'
                    : 'Nenhum videoclipe selecionado'}
                </b>
                <span>{videoStatus.message}</span>
              </div>
            )}
          </section>

          <section className="spotifyControls">
            <div className="controlsHeader">
              <span className="controlsTitle">
                <Radio size={16} />
                CONTROLES DO SPOTIFY
              </span>
              <span className="lyricStatus">{repeatLabel}</span>
            </div>

            <div className="spotifyTransport">
              <button
                className={`spotifyIconButton ${track.shuffle ? 'spotifyActive' : ''}`}
                title="Shuffle normal"
                aria-label="Shuffle normal"
                onClick={toggleShuffle}
              >
                <Shuffle size={19} />
              </button>

              <button
                className="spotifyIconButton"
                title="Faixa anterior"
                aria-label="Faixa anterior"
                onClick={() => sendCommand({ type: 'previous' })}
              >
                <SkipBack size={21} fill="currentColor" />
              </button>

              <button
                className="spotifyPlayButton"
                title={track.paused ? 'Reproduzir' : 'Pausar'}
                aria-label={track.paused ? 'Reproduzir' : 'Pausar'}
                onClick={togglePlay}
              >
                {track.paused
                  ? <Play size={23} fill="currentColor" />
                  : <Pause size={23} fill="currentColor" />}
              </button>

              <button
                className="spotifyIconButton"
                title="Próxima faixa"
                aria-label="Próxima faixa"
                onClick={() => sendCommand({ type: 'next' })}
              >
                <SkipForward size={21} fill="currentColor" />
              </button>

              <button
                className={`spotifyIconButton ${track.repeatMode !== 0 ? 'spotifyActive' : ''}`}
                title={repeatLabel}
                aria-label={repeatLabel}
                onClick={cycleRepeat}
              >
                {track.repeatMode === 2
                  ? <Repeat1 size={19} />
                  : <Repeat size={19} />}
              </button>

              <button
                className={`spotifyIconButton smartShuffleButton ${track.smartShuffle ? 'spotifyActive' : ''}`}
                title={track.smartShuffle ? 'Desativar Shuffle Mágico' : 'Ativar Shuffle Mágico'}
                aria-label="Shuffle Mágico"
                onClick={toggleSmartShuffle}
              >
                <Sparkles size={19} />
              </button>
            </div>

            <div className="progressControls">
              <span>{formatTime(displayedPosition)}</span>

              <input
                type="range"
                min="0"
                max={Math.max(1, track.durationMs)}
                step="500"
                value={Math.min(
                  Math.max(0, displayedPosition),
                  track.durationMs || 1
                )}
                onChange={event => setSeekDraft(Number(event.target.value))}
                onPointerUp={seekToPosition}
                onKeyUp={seekToPosition}
                disabled={!track.durationMs}
              />

              <span>{formatTime(track.durationMs)}</span>
            </div>

            <div className="shuffleNote">
              <Sparkles size={14} />
              {track.smartShuffle
                ? 'Shuffle Mágico ativado pelo Spotify'
                : track.shuffle
                  ? 'Shuffle normal ativado'
                  : 'Shuffle desativado'}
            </div>

            <details className="syncDetails">
              <summary>
                <Clock size={15} />
                Ajustes de sincronização
              </summary>

              <div className="syncSettings">
                <label>Ponto inicial do videoclipe (segundos)</label>

                <div className="videoInput">
                  <input
                    type="number"
                    step="0.1"
                    value={offsetInput}
                    onChange={event => updateOffset(event.target.value)}
                    placeholder="Ex.: 14"
                  />
                  <span>segundos</span>
                </div>

                <small>
                  Valor positivo adianta o ponto inicial do vídeo.
                </small>

                <small>
                  Posição estimada no vídeo: {videoPosition.toFixed(1)}s
                </small>
              </div>
            </details>
          </section>
        </div>

        <section className="lyricsPanel">
          <div className="sectionTitle">
            <span>
              <Music2 size={17} />
              LETRAS
            </span>
            <span className="lyricStatus">{status}</span>
          </div>

          <div className="lyrics">
            {lines.length ? (
              lines.map((line, index) => (
                <p
                  key={index}
                  className={
                    index === current
                      ? 'active'
                      : index < current
                        ? 'past'
                        : ''
                  }
                >
                  {line.text}
                </p>
              ))
            ) : (
              <div className="lyricsEmpty">
                <AlertCircle size={22} />
                <span>
                  {lyrics ||
                    'As letras sincronizadas aparecerão aqui quando forem encontradas.'}
                </span>
              </div>
            )}
          </div>

          <div className="offset">
            <label>Sincronização das letras</label>
            <span>As letras acompanham a posição do Spotify.</span>
          </div>
        </section>
      </section>

      <footer>
        Spotify controla o áudio · YouTube controla o vídeo
      </footer>
    </main>
  );
}
