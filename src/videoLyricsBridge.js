(function () {
  const BRIDGE_URL = "ws://127.0.0.1:43821";

  const INITIAL_RETRY_DELAY = 3000;
  const MAX_RETRY_DELAY = 60000;

  // Modos internos confirmados no Spotify:
  // 0 = OFF | 1 = SHUFFLE NORMAL | 2 = SMART SHUFFLE
  const SHUFFLE_MODE = {
    OFF: 0,
    NORMAL: 1,
    SMART: 2
  };

  let socket = null;
  let lastTrack = "";
  let reconnectTimer = null;
  let retryDelay = INITIAL_RETRY_DELAY;
  let sendingTrack = false;

  function scheduleReconnect() {
    if (reconnectTimer !== null) return;

    const delay = retryDelay;
    retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY);

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function getContextUri() {
    return Spicetify.Player?.data?.context?.uri || null;
  }

  async function getShuffleMode() {
    const contextualShuffle =
      Spicetify.Platform?.PlayerAPI?._contextualShuffle;

    if (!contextualShuffle) {
      return Spicetify.Player?.getShuffle()
        ? SHUFFLE_MODE.NORMAL
        : SHUFFLE_MODE.OFF;
    }

    const contextUri = getContextUri();
    if (!contextUri) {
      return Spicetify.Player?.getShuffle()
        ? SHUFFLE_MODE.NORMAL
        : SHUFFLE_MODE.OFF;
    }

    try {
      return await contextualShuffle.getContextualShuffleMode(contextUri);
    } catch (error) {
      console.warn(
        "[Video Lyrics] Não foi possível consultar o modo de shuffle:",
        error
      );

      return Spicetify.Player?.getShuffle()
        ? SHUFFLE_MODE.NORMAL
        : SHUFFLE_MODE.OFF;
    }
  }

  async function setShuffleMode(mode) {
    const contextualShuffle =
      Spicetify.Platform?.PlayerAPI?._contextualShuffle;

    const contextUri = getContextUri();

    if (!contextualShuffle || !contextUri) {
      throw new Error(
        "A API de shuffle contextual ou o contexto atual do Spotify não está disponível."
      );
    }

    if (
      mode !== SHUFFLE_MODE.OFF &&
      mode !== SHUFFLE_MODE.NORMAL &&
      mode !== SHUFFLE_MODE.SMART
    ) {
      throw new Error("Modo de shuffle inválido: " + mode);
    }

    await contextualShuffle.setContextualShuffleMode(contextUri, mode);
  }

  async function executeCommand(command) {
    const player = Spicetify.Player;
    if (!command || !player) return;

    switch (command.type) {
      case "play":
        await player.play();
        break;

      case "pause":
        await player.pause();
        break;

      case "next":
        await player.next();
        break;

      case "previous":
        await player.back();
        break;

      case "seek":
        player.seek(Number(command.position));
        break;

      case "repeat":
        player.setRepeat(Number(command.mode));
        break;

      case "shuffle":
        // O modo 1 é shuffle normal, separado do Smart Shuffle.
        await setShuffleMode(
          Boolean(command.state)
            ? SHUFFLE_MODE.NORMAL
            : SHUFFLE_MODE.OFF
        );
        break;

      case "smartShuffle":
        // O modo 2 é o Smart Shuffle. Desligá-lo retorna ao modo OFF.
        await setShuffleMode(
          Boolean(command.state)
            ? SHUFFLE_MODE.SMART
            : SHUFFLE_MODE.OFF
        );
        break;

      default:
        console.warn(
          "[Video Lyrics] Comando desconhecido:",
          command.type
        );
    }

    setTimeout(() => {
      sendTrack();
    }, 250);
  }

  function connect() {
    if (
      socket &&
      (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      )
    ) {
      return;
    }

    let currentSocket;

    try {
      currentSocket = new WebSocket(BRIDGE_URL);
      socket = currentSocket;
    } catch (error) {
      socket = null;
      scheduleReconnect();
      return;
    }

    currentSocket.onopen = () => {
      if (socket !== currentSocket) return;

      retryDelay = INITIAL_RETRY_DELAY;

      console.log("[Video Lyrics] Conectado ao aplicativo!");
      sendTrack();
    };

    currentSocket.onerror = () => {
      // O onclose cuida da reconexão.
    };

    currentSocket.onclose = () => {
      if (socket !== currentSocket) return;

      socket = null;
      scheduleReconnect();
    };

    currentSocket.onmessage = async event => {
      try {
        const message = JSON.parse(event.data);

        if (message.type !== "command") return;

        await executeCommand(message.command);
      } catch (error) {
        console.error(
          "[Video Lyrics] Erro ao executar comando:",
          error
        );
      }
    };
  }

  async function sendTrack() {
    if (
      sendingTrack ||
      !socket ||
      socket.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    sendingTrack = true;

    try {
      const player = Spicetify.Player;
      const metadata = player?.data?.item?.metadata;

      if (!metadata) return;

      const title = metadata.title || "";
      const artist = metadata.artist_name || "";

      if (!title || !artist) return;

      const trackKey = title + " - " + artist;
      const shuffleMode = await getShuffleMode();

      // O socket pode ter fechado enquanto a consulta assíncrona acontecia.
      if (!socket || socket.readyState !== WebSocket.OPEN) return;

      const track = {
        type: "track",
        title,
        artist,
        album: metadata.album_title || "",
        durationMs: player.getDuration() || 0,
        positionMs: player.getProgress() || 0,
        paused: !player.isPlaying(),
        repeatMode: player.getRepeat(),

        // Não usar Player.getShuffle() aqui: ele retorna true tanto
        // para shuffle normal quanto para Smart Shuffle.
        shuffle: shuffleMode === SHUFFLE_MODE.NORMAL,
        smartShuffle: shuffleMode === SHUFFLE_MODE.SMART
      };

      socket.send(JSON.stringify(track));

      if (lastTrack !== trackKey) {
        console.log("[Video Lyrics] Música:", trackKey);
        lastTrack = trackKey;
      }
    } catch (error) {
      console.warn(
        "[Video Lyrics] Não foi possível enviar o estado da faixa:",
        error
      );
    } finally {
      sendingTrack = false;
    }
  }

  function init() {
    if (!Spicetify.Player || !Spicetify.Platform?.PlayerAPI) {
      setTimeout(init, 500);
      return;
    }

    console.log("[Video Lyrics] Extensão carregada!");

    connect();

    Spicetify.Player.addEventListener("songchange", sendTrack);
    Spicetify.Player.addEventListener("onplaypause", sendTrack);
    Spicetify.Player.addEventListener("onprogress", sendTrack);

    setInterval(() => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        sendTrack();
      }
    }, 1000);
  }

  init();
})();
