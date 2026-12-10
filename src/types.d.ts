export {};
declare global {
  interface Window {
    companion?: { onTrack: (callback: (track: {title:string;artist:string;album:string;durationMs:number;positionMs:number;paused:boolean}) => void) => () => void };
  }
}
