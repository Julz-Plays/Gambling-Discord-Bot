require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { Client, GatewayIntentBits } = require("discord.js");

const PREFIX = "!";
const STARTING_BALANCE = 500;
const DATA_DIR = path.join(__dirname, "data");
const BALANCES_FILE = path.join(DATA_DIR, "balances.json");
const ACTIVE_GAMES = new Set();

if (!process.env.DISCORD_TOKEN) {
  throw new Error("DISCORD_TOKEN is missing in .env");
}

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

if (!fs.existsSync(BALANCES_FILE)) {
  fs.writeFileSync(BALANCES_FILE, JSON.stringify({}, null, 2));
}

function readBalances() {
  try {
    return JSON.parse(fs.readFileSync(BALANCES_FILE, "utf8"));
  } catch {
    return {};
  }
}

function writeBalances(balances) {
  fs.writeFileSync(BALANCES_FILE, JSON.stringify(balances, null, 2));
}

function getBalance(userId) {
  const balances = readBalances();
  return balances[userId] ?? 0;
}

function setBalance(userId, value) {
  const balances = readBalances();
  balances[userId] = Math.max(0, value);
  writeBalances(balances);
}

function updateBalance(userId, delta) {
  const next = Math.max(0, getBalance(userId) + delta);
  setBalance(userId, next);
  return next;
}

function formatMoney(amount) {
  return `${amount} dollary doo${amount === 1 ? "" : "'s"}`;
}

function createDeck() {
  const suits = ["S", "H", "D", "C"];
  const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const deck = [];

  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({ suit, rank });
    }
  }

  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  return deck;
}

function handValue(hand) {
  let total = 0;
  let aces = 0;

  for (const card of hand) {
    if (["J", "Q", "K"].includes(card.rank)) total += 10;
    else if (card.rank === "A") {
      total += 11;
      aces += 1;
    } else total += Number(card.rank);
  }

  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }

  return total;
}

function renderCard(card) {
  const suitMap = { S: "♠", H: "♥", D: "♦", C: "♣" };
  return `${card.rank}${suitMap[card.suit]}`;
}

function renderHand(hand) {
  return hand.map(renderCard).join(" ");
}

async function waitForReply(channel, userId, validator, timeoutMs = 30000) {
  try {
    const collected = await channel.awaitMessages({
      filter: (m) => m.author.id === userId && validator(m),
      max: 1,
      time: timeoutMs,
      errors: ["time"],
    });
    return collected.first();
  } catch {
    return null;
  }
}

async function runBlackjack(message, bet) {
  const userId = message.author.id;
  ACTIVE_GAMES.add(userId);
  updateBalance(userId, -bet);

  const deck = createDeck();
  const player = [deck.pop(), deck.pop()];
  const dealer = [deck.pop(), deck.pop()];

  let done = false;
  while (!done) {
    const playerTotal = handValue(player);
    if (playerTotal > 21) break;

    await message.channel.send(
      [
        `${message.author}, your bet is ${formatMoney(bet)}.`,
        `Your hand: ${renderHand(player)} (${playerTotal})`,
        `Dealer hand: ${renderCard(dealer[0])} ??`,
        "Reply with `hit` or `stand` (only your reply will be accepted).",
      ].join("\n")
    );

    const reply = await waitForReply(
      message.channel,
      userId,
      (m) => ["hit", "stand"].includes(m.content.trim().toLowerCase()),
      45000
    );

    if (!reply) {
      await message.channel.send(`${message.author}, time ran out. Hand canceled and your bet is refunded.`);
      updateBalance(userId, bet);
      ACTIVE_GAMES.delete(userId);
      return;
    }

    const action = reply.content.trim().toLowerCase();
    if (action === "hit") {
      player.push(deck.pop());
    } else {
      done = true;
    }
  }

  const playerTotal = handValue(player);
  while (handValue(dealer) < 17) dealer.push(deck.pop());
  const dealerTotal = handValue(dealer);

  let outcome = "lose";
  let payout = 0;
  let line = "Dealer wins.";

  if (playerTotal > 21) {
    line = "Bust! You lose.";
  } else if (dealerTotal > 21 || playerTotal > dealerTotal) {
    outcome = "win";
    payout = bet * 2;
    updateBalance(userId, payout);
    line = `You win! Payout is ${formatMoney(payout)} (2x).`;
  } else if (playerTotal === dealerTotal) {
    outcome = "push";
    payout = bet;
    updateBalance(userId, payout);
    line = "Push (tie). Your bet is returned.";
  }

  const balance = getBalance(userId);
  await message.channel.send(
    [
      `${message.author} blackjack result: **${outcome.toUpperCase()}**`,
      `Your hand: ${renderHand(player)} (${playerTotal})`,
      `Dealer hand: ${renderHand(dealer)} (${dealerTotal})`,
      line,
      `New balance: ${formatMoney(balance)}`,
    ].join("\n")
  );

  ACTIVE_GAMES.delete(userId);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.guild || !message.content.startsWith(PREFIX)) return;
  if (process.env.ALLOWED_CHANNEL_ID && message.channelId !== process.env.ALLOWED_CHANNEL_ID) return;

  const command = message.content.slice(PREFIX.length).trim().split(/\s+/)[0]?.toLowerCase();
  if (!command) return;

  if (command === "initial") {
    if (getBalance(message.author.id) > 0) {
      await message.reply(`You already have ${formatMoney(getBalance(message.author.id))}.`);
      return;
    }
    setBalance(message.author.id, STARTING_BALANCE);
    await message.reply(`You have received ${formatMoney(STARTING_BALANCE)} to start gambling.`);
    return;
  }

  if (command === "blackjack") {
    const userId = message.author.id;
    if (ACTIVE_GAMES.has(userId)) {
      await message.reply("You already have an active blackjack game.");
      return;
    }

    const balance = getBalance(userId);
    if (balance <= 0) {
      await message.reply("No funds found. Use `!initial` first.");
      return;
    }

    await message.reply(
      `${message.author}, how much do you want to bet? Reply with a whole number up to ${balance}.`
    );

    const betReply = await waitForReply(
      message.channel,
      userId,
      (m) => {
        const value = Number(m.content.trim());
        return Number.isInteger(value) && value > 0 && value <= getBalance(userId);
      },
      45000
    );

    if (!betReply) {
      await message.channel.send(`${message.author}, no valid bet received in time.`);
      return;
    }

    const bet = Number(betReply.content.trim());
    await runBlackjack(message, bet);
  }
});

client.once("ready", () => {
  console.log(`Pte Sm0key is online as ${client.user.tag}`);
});

client.login(process.env.DISCORD_TOKEN);
