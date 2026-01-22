require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { sequelize } = require('./models');
const sessionRoutes = require('./routes/session');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.use('/api', sessionRoutes);

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'OK' });
});

const startServer = async () => {
    try {
        await sequelize.authenticate();
        console.log('Database connection established.');
        await sequelize.sync();
        console.log('Database models synced.');
        app.listen(PORT, '0.0.0.0', () => {
            console.log(`Server running on port ${PORT}`);
        });
    } catch (err) {
        console.error('Failed to start server:', err);
        process.exit(1);
    }
};

if (require.main === module) {
    startServer();
}

module.exports = app;
