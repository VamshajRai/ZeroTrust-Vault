require('dotenv').config();
const app = require('./app');
const connectDB = require('./config/db');

for (const k of ['MONGO_URI', 'JWT_ACCESS_SECRET', 'MFA_ENC_KEY', 'CLIENT_URL']) {
  if (!process.env[k]) { console.error(`Missing env var ${k}`); process.exit(1); }
}

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`API listening on :${port}`));
connectDB().catch(err => console.error('MongoDB connection failed:', err.message));
