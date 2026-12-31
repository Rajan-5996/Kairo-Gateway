/** Takes the place of Continue's provider setup: all models come from the Kairo app. */
export function ConnectKairo() {
  return (
    <div className="border-border bg-editor m-2 rounded-lg border border-solid p-4 text-center">
      <h2 className="m-0 text-base">Connect to Kairo</h2>
      <p className="text-description mb-0">
        Open the Kairo app, then click <strong>Kairo</strong> in the status bar
        and paste your API key. Your models appear here.
      </p>
    </div>
  );
}
