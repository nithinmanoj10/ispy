# Through Your Lens: photo scavenger hunt

- `index.html`: the guest game
- `host.html`: prompts, open/close, pick and show the winners, remove photos, download everything
- `screen.html`: big screen with photos, then the winners, and the join QR code

GitHub Pages serves these files. Supabase stores the players and photos.

## Setup

1. **Create a free project** at supabase.com. Under **Authentication**, find the sign-in settings and turn on
   **Allow anonymous sign-ins**. Then open **Rate Limits** and raise anonymous sign-ins from 30 to 200 an hour.
   Everyone on the venue Wi-Fi counts as one address, so the default would block guests after the 30th.
2. **Create the database**: open **SQL Editor**, paste all of `supabase/schema.sql` and run it once.
3. **Create your host login**: under **Authentication > Users**, add a user with your email and a strong password
   (tick auto-confirm). Then run this in the SQL Editor with that email:

   ```sql
   insert into public.hosts select id from auth.users where email = 'you@example.com';
   ```

4. **Connect the app**: put the project URL and the publishable (anon) key in `config.js`.
   Never use the secret or service_role key, because this file is public.
5. **Publish**: push this folder to a public GitHub repository, then choose
   **Settings > Pages > Deploy from a branch > main / root**.
6. Open `host.html` on the published site and log in. It shows the guest link. `screen.html` shows it as a QR code.

If your database was made before photo captions existed, also run `supabase/captions.sql` once in the SQL Editor.
If it was made before winners existed, run `supabase/winners.sql` too.
If it stops at 60 guests, run `supabase/guests.sql`. Now it stops at 90.

## Try it on this computer

    python3 -m http.server 8000

Then open http://localhost:8000/host.html. Run the tests with `node --test`.

## Clear test data before the event

Remove test photos on the host page first (this also deletes the files), then run in the SQL Editor:

```sql
delete from public.players;
```

## Event checklist

- The day before: open the host page. Free Supabase projects pause after a week without use.
- Test one iPhone and one Android phone on the venue's network.
- When the time is up: close the game and pick a winner for each prompt on the host page. Then present them from the big screen: space, the right arrow, a click or a presentation clicker goes on, the left arrow goes back. Phones show the winners at the last step.
- Afterwards: download all photos on a computer. They arrive as one ZIP file.
