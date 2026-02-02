require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const cron = require('node-cron');

// Replace with your actual token from @BotFather
const token = process.env.TELEGRAM_BOT_TOKEN;

if (!token) {
    console.error("ERROR: TELEGRAM_BOT_TOKEN is not defined in the .env file.");
    process.exit(1);
}
const bot = new TelegramBot(token, { polling: true });
const DATA_FILE = 'data/config.json';
const MY_CHAT_ID = process.env.MY_CHAT_ID;
// --- CORE LOGIC: DATA MANAGEMENT ---

function getAppData() {
    if (!fs.existsSync(DATA_FILE)) {
        // Fallback if file is missing
        return { total_budget: 0, daily_fixed_expense: 0, current_month: "", manual_spent: 0, expenses: [] };
    }
    
    let data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const now = new Date();
    const realMonth = `${now.getFullYear()}-${now.getMonth() + 1}`;

    // AUTO-RESET: Checks if calendar month has changed
    if (data.current_month !== realMonth) {
        console.log(`Resetting for new month: ${realMonth}`);
        data.current_month = realMonth;
        data.manual_spent = 0;
        data.expenses = []; 
        saveAppData(data);
    }
    return data;
}

function saveAppData(data) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// --- MESSAGE TEMPLATES ---

const HELP_MESSAGE = `
🤖 **Budget Tracker Assistant**
I help you manage money day-by-day.

**Commands:**
📊 /status - Your current spending power.
💸 /spend [amt] [note] - Log an expense.
📜 /history - Detailed monthly report.
❓ /help - Show this guide.

**Logic:**
• (Monthly Budget ÷ Days) = Daily Limit.
• Daily Limit - Fixed Costs = Starting Power.
• Any unspent money carries over to tomorrow!
`;

// --- COMMAND HANDLERS ---

// 1. Help & Start
bot.onText(/\/start|\/help/, (msg) => {
    bot.sendMessage(msg.chat.id, HELP_MESSAGE, { parse_mode: 'Markdown' });
});

// 2. Status (The Math Engine)
bot.onText(/\/status/, (msg) => {
    const data = getAppData();
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const today = now.getDate();

    // The Allowance Logic
    const dailyTotalLimit = data.total_budget / daysInMonth;
    const allowedUntilNow = dailyTotalLimit * today;
    const totalFixedSoFar = data.daily_fixed_expense * today;
    
    // Remaining = (Allowance for days passed) - (Fixed costs) - (Manual spending)
    const availableToday = allowedUntilNow - totalFixedSoFar - data.manual_spent;

    let response = `🗓 **Status: ${data.current_month} (Day ${today}/${daysInMonth})**\n`;
    response += `----------------------------\n`;
    response += `✅ **Spending Power: ${availableToday.toFixed(2)}**\n`;
    response += `✅ ** Daily Total Limit: ${dailyTotalLimit.toFixed(2)}**\n`;
    response += `----------------------------\n`;
    response += `🏠 Fixed Daily: ${data.daily_fixed_expense}\n`;
    response += `🛍️ Manual Total: ${data.manual_spent}\n\n`;
    response += `_This includes all carry-over from previous days._`;

    bot.sendMessage(msg.chat.id, response, { parse_mode: 'Markdown' });
});

// 3. Spend (Recording)
// Supports: /spend 500 OR /spend 500 lunch
bot.onText(/\/spend (\d+)(?:\s+(.+))?/, (msg, match) => {
    const amount = parseInt(match[1]);
    const note = match[2] || 'No note';
    const data = getAppData();
    
    const newEntry = {
        date: new Date().toLocaleDateString(),
        amount: amount,
        note: note
    };

    data.manual_spent += amount;
    data.expenses.push(newEntry);
    saveAppData(data);

    bot.sendMessage(msg.chat.id, `✅ Logged **${amount}** for "${note}".\nCheck /status.`);
});

bot.onText(/\/history/, (msg) => {
    const data = getAppData();
    
    if (!data.expenses || data.expenses.length === 0) {
        return bot.sendMessage(msg.chat.id, "🚫 **No expenses recorded yet.**\nUse `/spend [amount] [note]` to log your first one!", { parse_mode: 'Markdown' });
    }

    let report = `📜 **DETAILED REPORT: ${data.current_month}**\n`;
    report += `============================\n\n`;

    // Grouping logic (optional, but here we just format the list)
    data.expenses.forEach((item, i) => {
        // Formats each line: 01. 📅 02/02 - $500 (Coffee)
        const index = (i + 1).toString().padStart(2, '0');
        report += `**${index}.** 📅 \`${item.date}\`  —  **${item.amount}**\n`;
        report += `      └─ 🏷️ _${item.note}_\n\n`;
    });

    const now = new Date();
    const today = now.getDate();
    const avgSpend = (data.manual_spent / today).toFixed(2);

    report += `============================\n`;
    report += `📈 **MONTHLY SUMMARY**\n`;
    report += `• Manual Total: **${data.manual_spent}**\n`;
    report += `• Daily Avg: **${avgSpend}**\n`;
    report += `----------------------------\n`;
    report += `_Use /status for your current limit._`;

    bot.sendMessage(msg.chat.id, report, { parse_mode: 'Markdown' });
});

// 5. Catch-All for Random Messages
bot.on('message', (msg) => {
    // Check if it's text and NOT a command (doesn't start with /)
    if (msg.text && !msg.text.startsWith('/')) {
        bot.sendMessage(msg.chat.id, `I didn't recognize that command. \n${HELP_MESSAGE}`, { parse_mode: 'Markdown' });
    }
});

console.log("Budget Bot is active...");

// 1. Morning Status Report (8:00 AM)
cron.schedule('0 8 * * *', () => {
    if (MY_CHAT_ID) {
        const report = "☀️ **Good Morning!**\n\n" + generateStatusReport();
        bot.sendMessage(MY_CHAT_ID, report, { parse_mode: 'Markdown' });
    }
}, { timezone: "Asia/Kolkata" });


// 2. Night Reminders (9:00 PM and 10:00 PM and 11 PM)
cron.schedule('0 21,22,23 * * *', () => {
    if (MY_CHAT_ID) {
        bot.sendMessage(MY_CHAT_ID, "🌙 **Reminder:** Don't forget to log your expenses for today using `/spend`!");
    }
}, { timezone: "Asia/Kolkata" });

