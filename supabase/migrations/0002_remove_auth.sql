-- Remove the login requirement: the app is now open (no accounts), so writes
-- must be allowed for the anon role as well. Run this in the Supabase SQL
-- Editor of project yqkohfompkelunngtfsh.

drop policy "authenticated write tournaments" on tournaments;
drop policy "authenticated write players" on players;
drop policy "authenticated write game_pool" on game_pool;
drop policy "authenticated write matches" on matches;

create policy "public write tournaments" on tournaments for all using (true) with check (true);
create policy "public write players" on players for all using (true) with check (true);
create policy "public write game_pool" on game_pool for all using (true) with check (true);
create policy "public write matches" on matches for all using (true) with check (true);
