const express = require('express');
const router = express.Router();
const { Session, Execution } = require('../models');
const { executionQueue } = require('../queue');

// 2.1.1 POST /code-sessions
router.post('/code-sessions', async (req, res) => {
    try {
        const { language, source_code } = req.body;
        const session = await Session.create({
            language: language || 'python',
            source_code: source_code || '',
        });
        res.status(201).json({
            session_id: session.id,
            status: session.status,
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2.1.2 GET /code-sessions/{session_id}
router.get('/code-sessions/:session_id', async (req, res) => {
    try {
        const { session_id } = req.params;
        const session = await Session.findByPk(session_id);
        if (!session) return res.status(404).json({ error: 'Session not found' });
        res.json(session);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2.1.2 PATCH /code-sessions/{session_id}
router.patch('/code-sessions/:session_id', async (req, res) => {
    try {
        const { session_id } = req.params;
        const { language, source_code } = req.body;
        const session = await Session.findByPk(session_id);
        if (!session) return res.status(404).json({ error: 'Session not found' });

        await session.update({ language, source_code });
        res.json({
            session_id: session.id,
            status: session.status,
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2.1.3 POST /code-sessions/{session_id}/run
router.post('/code-sessions/:session_id/run', async (req, res) => {
    try {
        const { session_id } = req.params;
        const session = await Session.findByPk(session_id);
        if (!session) return res.status(404).json({ error: 'Session not found' });

        const execution = await Execution.create({
            sessionId: session.id,
            status: 'QUEUED',
        });

        await executionQueue.add('execute', {
            execution_id: execution.id,
            language: session.language,
            source_code: session.source_code,
        });

        res.json({
            execution_id: execution.id,
            status: execution.status,
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2.2.1 GET /executions/{execution_id}
router.get('/executions/:execution_id', async (req, res) => {
    try {
        const { execution_id } = req.params;
        const execution = await Execution.findByPk(execution_id);
        if (!execution) return res.status(404).json({ error: 'Execution not found' });

        const response = {
            execution_id: execution.id,
            status: execution.status,
        };

        if (execution.status === 'COMPLETED' || execution.status === 'FAILED' || execution.status === 'TIMEOUT') {
            response.stdout = execution.stdout;
            response.stderr = execution.stderr;
            response.execution_time_ms = execution.execution_time_ms;
        }

        res.json(response);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
