import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy | Contour for Hevy" };

export default function Privacy() {
  return (
    <main className="prose">
      <p><Link href="/">Back to the map</Link></p>
      <h1>Where your data goes</h1>
      <h2>What Contour asks Hevy for</h2>
      <p>
        Permission to read your workouts and your exercises (<code>read-workout</code> and <code>read-exercise</code>). Hevy also
        shares your username and profile picture with every connected app. Contour can&apos;t add, change or delete anything in
        Hevy, and it doesn&apos;t ask for body measurements or your profile.
      </p>
      <h2>What it keeps, and where</h2>
      <ul>
        <li>
          From each workout: the date, exercise names, set types, weights and reps. This passes through Contour&apos;s server on its
          way to you and is stored only in this browser. Notes, descriptions, photos and videos are dropped on the server.
        </li>
        <li>Your Hevy access keys and username, in an encrypted cookie in this browser. Contour has no database.</li>
        <li>Your unit choice and any sets you put back on the map, in this browser.</li>
      </ul>
      <h2>What it doesn&apos;t do</h2>
      <p>
        No ads, no analytics, no AI, no selling or sharing, and no comparing you with other people. Images you save are drawn in
        your browser and go only where you send them.
      </p>
      <h2>Removing it</h2>
      <p>
        Disconnect in Contour deletes the cookie and every stored workout from this browser. To end Contour&apos;s access at
        Hevy&apos;s side too, remove it in your Hevy profile settings under &ldquo;Apps and AI plugins&rdquo;. Next time you open
        Contour it notices and deletes the stored workouts. Unused cookies expire after 60 days.
      </p>
      <h2>Why this is allowed</h2>
      <p>Contour uses your data to draw the map you asked for when you connected it. You can stop at any time.</p>
    </main>
  );
}
