const mongoose = require('mongoose');

module.exports = async function connectDB() {
  mongoose.set('sanitizeFilter', true); // extra NoSQL-injection defence
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  console.log('MongoDB connected');
};
