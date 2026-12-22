const mongoose = require('mongoose');

let cached = global.__mongooseCache || (global.__mongooseCache = { conn: null, promise: null });

/**
 * Connect to MongoDB using Mongoose (serverless-safe low pool size for Atlas M0)
 */
const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured');
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(process.env.MONGODB_URI, {
      maxPoolSize: 5,
      minPoolSize: 0,
      maxIdleTimeMS: 60000,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 20000
    })
      .then((conn) => {
        cached.conn = conn;
        console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
        return conn;
      })
      .catch((error) => {
        cached.promise = null;
        throw error;
      });
  }

  return cached.promise;
};

module.exports = connectDB;
