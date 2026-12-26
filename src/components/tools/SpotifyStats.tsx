import { useEffect, useState, useRef, useMemo } from "react";
import JSZip from "jszip";
import { type Track } from "@/types/spotify";

const CHUNK_SIZE = 1000; // Process 1000 tracks at a time

export default function SpotifyStats() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string>("");
  const [files, setFiles] = useState<{ name: string; content: string }[]>([]);
  const [tracks, setTracks] = useState<Map<string, Track[]>>(new Map());
  const [artists, setArtists] = useState<Map<string, number>>(new Map());
  const [timeframe, setTimeframe] = useState<string>("year");
  const [dateRange, setDateRange] = useState<{
    start: string;
    end: string;
  }>({
    start: new Date(new Date().setFullYear(new Date().getFullYear() - 1))
      .toISOString()
      .split("T")[0],
    end: new Date().toISOString().split("T")[0],
  });
  const [isCustomRange, setIsCustomRange] = useState(false);
  const [pendingDateRange, setPendingDateRange] = useState<{
    start: string;
    end: string;
  }>(dateRange);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);

  const resetData = () => {
    setStatus("");
    setFiles([]);
    setTracks(new Map());
    setArtists(new Map());
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file || !file.name.endsWith(".zip")) {
      setStatus("Please select a zip file");
      return;
    }

    try {
      setIsLoading(true);
      setStatus("Processing zip file...");
      const zip = new JSZip();
      const contents = await zip.loadAsync(file);
      const extractedFiles: { name: string; content: string }[] = [];

      for (const [filename, file] of Object.entries(contents.files)) {
        if (
          !file.dir &&
          filename.endsWith(".json") &&
          filename.includes("Audio")
        ) {
          const content = await file.async("text");
          extractedFiles.push({ name: filename, content });
        }
      }

      setFiles(extractedFiles);
      setStatus(
        extractedFiles.length > 0
          ? `Successfully extracted ${extractedFiles.length} files`
          : "No Spotify Audio JSON files were found in that zip.",
      );
    } catch (error) {
      setStatus("Error processing zip file");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!files.length) return;
    const controller = new AbortController();
    void handleProcessFile(controller.signal);
    return () => controller.abort();
  }, [files, timeframe, isCustomRange, dateRange]);

  const processInChunks = async (
    tracks: Track[],
    startDate: Date,
    endDate: Date | null,
    signal: AbortSignal,
  ) => {
    const results = {
      tracks: new Map<string, Track[]>(),
      artists: new Map<string, number>(),
    };

    const totalChunks = Math.ceil(tracks.length / CHUNK_SIZE);
    let processedChunks = 0;

    for (let i = 0; i < tracks.length; i += CHUNK_SIZE) {
      if (signal.aborted) break;
      const chunk = tracks.slice(i, i + CHUNK_SIZE);

      // Process each chunk
      for (const track of chunk) {
        if (!track.skipped && track.ms_played > 10000) {
          const trackDate = new Date(track.ts);
          if (endDate && (trackDate < startDate || trackDate > endDate))
            continue;
          if (!endDate && trackDate < startDate) continue;

          const trackUri = track.spotify_track_uri;
          if (!trackUri) continue;

          if (results.tracks.has(trackUri)) {
            results.tracks.get(trackUri)?.push(track);
          } else {
            results.tracks.set(trackUri, [track]);
          }

          if (track.master_metadata_album_artist_name) {
            const artist = track.master_metadata_album_artist_name;
            results.artists.set(artist, (results.artists.get(artist) || 0) + 1);
          }
        }
      }

      // Update progress based on processed chunks
      processedChunks++;
      setProgress(Math.round((processedChunks / totalChunks) * 100));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    return results;
  };

  const handleProcessFile = async (signal: AbortSignal) => {
    try {
      setIsLoading(true);
      setProgress(0);

      const allTracks: Track[] = files.flatMap((file) =>
        JSON.parse(file.content),
      );

      const now = new Date();
      const startDate = isCustomRange
        ? new Date(dateRange.start)
        : (() => {
            const date = new Date();
            switch (timeframe) {
              case "month":
                date.setMonth(now.getMonth() - 1);
                break;
              case "6months":
                date.setMonth(now.getMonth() - 6);
                break;
              case "year":
                date.setFullYear(now.getFullYear() - 1);
                break;
              case "all":
                return new Date(0);
            }
            return date;
          })();

      const endDate = isCustomRange
        ? new Date(`${dateRange.end}T23:59:59.999Z`)
        : null;

      const results = await processInChunks(allTracks, startDate, endDate, signal);
      if (signal.aborted) return;

      setTracks(results.tracks);
      setArtists(results.artists);
    } catch (error) {
      console.error("Error parsing JSON:", error);
      setStatus("Error processing JSON data");
    } finally {
      if (!signal.aborted) {
        setIsLoading(false);
        setProgress(0);
      }
    }
  };

  // Memoize the sorted artists and tracks
  const sortedArtists = useMemo(
    () => [...artists.entries()].sort((a, b) => b[1] - a[1]),
    [artists],
  );

  const sortedTracks = useMemo(
    () => [...tracks.entries()].sort((a, b) => b[1].length - a[1].length),
    [tracks],
  );

  // Memoize the artist list component
  const ArtistList = useMemo(
    () => (
      <div className="max-h-[500px] space-y-3 overflow-y-auto pr-2">
        {sortedArtists.map(([artist, count], index) => (
          <div
            key={artist}
            className="flex items-center justify-between text-sm"
          >
            <span className="flex items-center gap-2">
              <span className="min-w-[2rem] text-muted-foreground">
                {index + 1}.
              </span>
              <span>{artist}</span>
            </span>
            <span className="text-muted-foreground">
              {count} {count === 1 ? "play" : "plays"}
            </span>
          </div>
        ))}
      </div>
    ),
    [sortedArtists],
  );

  // Memoize the track list component
  const TrackList = useMemo(
    () => (
      <div className="max-h-[500px] space-y-3 overflow-y-auto pr-2">
        {sortedTracks.map(([uri, trackList], index) => (
          <div key={uri} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              <span className="min-w-[2rem] text-muted-foreground">
                {index + 1}.
              </span>
              <div className="flex flex-col">
                <span>{trackList[0].master_metadata_track_name}</span>
              </div>
            </span>
            <span className="text-muted-foreground">
              {trackList.length} {trackList.length === 1 ? "play" : "plays"}
            </span>
          </div>
        ))}
      </div>
    ),
    [sortedTracks],
  );
  const uploadInputId = "spotify-data-export";
  const uploadHelpId = "spotify-data-export-help";
  const timeframePresetId = "spotify-timeframe-preset";
  const timeframeCustomId = "spotify-timeframe-custom";
  const timeframeSelectId = "spotify-timeframe";
  const startDateId = "spotify-start-date";
  const endDateId = "spotify-end-date";

  return (
    <div className="space-y-5">
      <div className="tool-panel">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <label htmlFor={uploadInputId} className="flex-1 space-y-2">
            <span className="tool-label">Spotify data export (.zip)</span>
            <input
              id={uploadInputId}
              ref={fileInputRef}
              type="file"
              accept=".zip"
              aria-describedby={uploadHelpId}
              onChange={handleFileUpload}
              disabled={isLoading}
              className="tool-field h-11 w-full file:mr-4 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground"
            />
          </label>
          {files.length > 0 && (
            <button
              type="button"
              onClick={resetData}
              disabled={isLoading}
              className="tool-button-danger sm:mt-7"
            >
              Reset
            </button>
          )}
        </div>
        <p
          id={uploadHelpId}
          className="mt-3 text-sm leading-6 text-muted-foreground"
        >
          Use a Spotify Extended Streaming History zip that contains JSON files
          with Audio in the filename.
        </p>
        <div
          className="flex items-center gap-2"
          role={status.toLowerCase().includes("error") ? "alert" : "status"}
          aria-live="polite"
        >
          {status && (
            <p className="flex-1 text-sm text-muted-foreground">
              {status}
            </p>
          )}
          {isLoading && (
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          )}
        </div>
      </div>

      {files.length === 0 && (
        <section className="grid gap-4 text-sm md:grid-cols-3">
          <div className="rounded-lg border border-border bg-card px-4 py-4">
            <h2 className="font-semibold text-foreground">Local processing</h2>
            <p className="mt-2 leading-6 text-muted-foreground">
              The zip is parsed in the browser and the file is not sent to an
              app endpoint.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card px-4 py-4">
            <h2 className="font-semibold text-foreground">Expected input</h2>
            <p className="mt-2 leading-6 text-muted-foreground">
              Export Extended Streaming History from Spotify and keep the JSON
              files inside the downloaded zip.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card px-4 py-4">
            <h2 className="font-semibold text-foreground">Result preview</h2>
            <p className="mt-2 leading-6 text-muted-foreground">
              After parsing, the tool shows top artists and tracks for a preset
              or custom date range.
            </p>
          </div>
        </section>
      )}

      {files.length > 0 && (
        <div className="relative space-y-4">
          {isLoading && (
            <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background/50 backdrop-blur-sm">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              {progress > 0 && (
                <div className="flex flex-col items-center gap-2">
                  <div className="h-2 w-48 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: progress + "%" }}
                    />
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {progress}%
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="tool-panel space-y-4">
            <div className="flex items-center gap-4">
              <label htmlFor={timeframePresetId} className="flex items-center gap-2">
                <input
                  id={timeframePresetId}
                  type="radio"
                  name="spotify-timeframe-mode"
                  checked={!isCustomRange}
                  onChange={() => setIsCustomRange(false)}
                  className="h-4 w-4"
                />
                <span>Preset range</span>
              </label>
              <label htmlFor={timeframeCustomId} className="flex items-center gap-2">
                <input
                  id={timeframeCustomId}
                  type="radio"
                  name="spotify-timeframe-mode"
                  checked={isCustomRange}
                  onChange={() => setIsCustomRange(true)}
                  className="h-4 w-4"
                />
                <span>Custom range</span>
              </label>
            </div>

            {!isCustomRange ? (
              <label htmlFor={timeframeSelectId} className="space-y-2">
                <span className="tool-label">Preset timeframe</span>
                <select
                  id={timeframeSelectId}
                  value={timeframe}
                  onChange={(e) => setTimeframe(e.target.value)}
                  className="tool-field flex h-10 w-full"
                >
                  <option value="month">Last Month</option>
                  <option value="6months">Last 6 Months</option>
                  <option value="year">Last Year</option>
                  <option value="all">All Time</option>
                </select>
              </label>
            ) : (
              <div className="flex gap-4">
                <div className="flex-1 space-y-2">
                  <label htmlFor={startDateId} className="text-sm text-muted-foreground">
                    Start Date
                  </label>
                  <input
                    id={startDateId}
                    type="date"
                    value={pendingDateRange.start}
                    onChange={(e) =>
                      setPendingDateRange((prev) => ({
                        ...prev,
                        start: e.target.value,
                      }))
                    }
                    className="tool-field flex h-10 w-full"
                  />
                </div>
                <div className="flex-1 space-y-2">
                  <label htmlFor={endDateId} className="text-sm text-muted-foreground">
                    End Date
                  </label>
                  <input
                    id={endDateId}
                    type="date"
                    value={pendingDateRange.end}
                    onChange={(e) =>
                      setPendingDateRange((prev) => ({
                        ...prev,
                        end: e.target.value,
                      }))
                    }
                    className="tool-field flex h-10 w-full"
                  />
                </div>
              </div>
            )}
            {isCustomRange && (
              <button
                type="button"
                onClick={() => setDateRange(pendingDateRange)}
                disabled={!pendingDateRange.start || !pendingDateRange.end}
                className="tool-button w-full"
              >
                Apply Range
              </button>
            )}
          </div>

          {tracks.size === 0 ? (
            !isLoading && (
              <p role="status">No plays found in this range. Try another range.</p>
            )
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="tool-panel">
                <h2 className="mb-4 text-xl font-semibold">Artists</h2>
                {ArtistList}
              </div>

              <div className="tool-panel">
                <h2 className="mb-4 text-xl font-semibold">Tracks</h2>
                {TrackList}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
