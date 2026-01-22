const { Sequelize, DataTypes } = require('sequelize');
const path = require('path');

const sequelize = new Sequelize({
    dialect: 'sqlite',
    storage: path.join(__dirname, '../../database.sqlite'),
    logging: false,
});

const Session = sequelize.define('Session', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },
    language: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    source_code: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    status: {
        type: DataTypes.ENUM('ACTIVE', 'INACTIVE'),
        defaultValue: 'ACTIVE',
    },
});

const Execution = sequelize.define('Execution', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },
    sessionId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    status: {
        type: DataTypes.ENUM('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'TIMEOUT'),
        defaultValue: 'QUEUED',
    },
    stdout: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    stderr: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    execution_time_ms: {
        type: DataTypes.INTEGER,
        allowNull: true,
    },
    startedAt: {
        type: DataTypes.DATE,
        allowNull: true,
    },
    completedAt: {
        type: DataTypes.DATE,
        allowNull: true,
    },
});

Session.hasMany(Execution, { foreignKey: 'sessionId' });
Execution.belongsTo(Session, { foreignKey: 'sessionId' });

module.exports = { sequelize, Session, Execution };
