# Code Heist local hosting

The `codex/local-branch` branch can host registration, admin controls, the player app, and the projector on a lab network with no internet connection. The app and Supabase run on one host computer. Supabase keeps the database and Auth on the host's loopback interface.

## Prepare the host while online

1. Use an Apple Silicon Mac with macOS 14 or newer, or a Linux host with x64 or arm64 and glibc 2.35 or newer. Install Node.js 22.12 or newer and Bun. [Native runtime requirements](https://supabase.com/docs/guides/local-development/docker-and-native-runtimes) · [Node.js](https://nodejs.org/) · [Bun](https://bun.sh/)
2. From this repository on `codex/local-branch`, run:

   ```sh
   bun install --frozen-lockfile
   bun run local:setup
   bun run local:admin organizer@example.com
   ```

   Use your organizer email and save the generated password. The first setup downloads the pinned Supabase CLI and native services, applies the repository's database migrations, and builds the app and game assets. The local database starts with the repository's seed content. Teams and organizers from a hosted database do not carry over automatically.

## Run offline

```sh
bun run local:start
```

On the host, open [Admin](http://localhost:3000/admin), [Player](http://localhost:3000/play), or [Projector](http://localhost:3000/projector). Sign in on the admin page and create the event batch. Open [Registration](http://localhost:3000/register) to submit teams.

To share with other computers, start with `bun run local:start --lan` on a trusted private lab network. Connect all devices to the same router or switch and share the printed LAN address, for example `http://192.168.1.10:3000/play`. Use the host's LAN address on remote devices. If the host firewall prompts, allow TCP port 3000 on the private network. Use the host's localhost address for organizer sign-in, since LAN traffic uses plain HTTP.

Press Ctrl+C to stop the app. Run `bun run local:stop` to stop Supabase and retain its data. Keep the installed dependencies and the ignored `.local-supabase/` directory on the host. That directory holds the Supabase runtime, database, and credentials. Rerun `bun run local:setup` when you update the branch or need to rebuild.

Supabase runs from the project's pinned CLI and local configuration. [Supabase local development documentation](https://supabase.com/docs/guides/local-development)
