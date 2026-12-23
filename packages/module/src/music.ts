/** A recording that the app can play as music. */
export interface MusicFile {
  /** File name with its extension, for example 'Workspace 1.wav'. It says where it is played. */
  name: string;
  /** Changes when the file does. */
  url: string;
  /** From the LiveBench folder, and not part of the app. */
  own: boolean;
}

export interface MusicFiles {
  /** What came with the app and what is in the LiveBench folder now. */
  list(): Promise<MusicFile[]>;
  /** Shows the Music folder in the LiveBench folder, and makes it if there is none. */
  reveal(): void;
}
