# Pte Sm0key

A Discord gambling bot using `!` commands with:
- `!initial` -> gives a user 500 dollary doo's (once)
- `!blackjack` -> asks for a bet, then runs blackjack

## Setup

1. Create a Discord bot in the [Discord Developer Portal](https://discord.com/developers/applications).
2. In bot settings, enable **Message Content Intent**.
3. Invite the bot to your server with permissions to read/send messages.
4. Copy `.env.example` to `.env` and set:
   - `DISCORD_TOKEN`
   - optional `ALLOWED_CHANNEL_ID` (to restrict commands to one channel)

## Run

```bash
npm install
npm start
```

## Gameplay

- Use `!initial` to claim your starting balance.
- Use `!blackjack` to start a hand.
- Bot asks bet amount (only your message counts).
- During hand, reply `hit` or `stand` (only your message counts).
- Win pays `2x` your bet, loss pays `0`.
- Tie returns your original bet.
