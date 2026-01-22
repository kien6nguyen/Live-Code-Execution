const request = require('supertest');
const app = require('../../src/index');
const { Session, Execution } = require('../../src/models');
const { executionQueue } = require('../../src/queue');

// Mock dependencies
jest.mock('../../src/models', () => ({
    Session: {
        create: jest.fn(),
        findByPk: jest.fn(),
    },
    Execution: {
        create: jest.fn(),
        findByPk: jest.fn(),
    },
    sequelize: {
        authenticate: jest.fn(),
        sync: jest.fn(),
    },
}));

jest.mock('../../src/queue', () => ({
    executionQueue: {
        add: jest.fn(),
    },
}));

describe('Session Routes', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('POST /api/code-sessions', () => {
        it('should create a new session', async () => {
            const mockSession = { id: 'session-123', status: 'ACTIVE' };
            Session.create.mockResolvedValue(mockSession);

            const res = await request(app)
                .post('/api/code-sessions')
                .send({ language: 'javascript', source_code: 'console.log(1)' });

            expect(res.statusCode).toEqual(201);
            expect(res.body).toEqual({
                session_id: 'session-123',
                status: 'ACTIVE',
            });
            expect(Session.create).toHaveBeenCalledWith({
                language: 'javascript',
                source_code: 'console.log(1)',
            });
        });
    });

    describe('GET /api/code-sessions/:session_id', () => {
        it('should return session details', async () => {
            const mockSession = { id: 'session-123', language: 'python', source_code: 'print(1)' };
            Session.findByPk.mockResolvedValue(mockSession);

            const res = await request(app).get('/api/code-sessions/session-123');

            expect(res.statusCode).toEqual(200);
            expect(res.body).toEqual(mockSession);
        });

        it('should return 404 if session not found', async () => {
            Session.findByPk.mockResolvedValue(null);
            const res = await request(app).get('/api/code-sessions/invalid');
            expect(res.statusCode).toEqual(404);
        });
    });

    describe('POST /api/code-sessions/:session_id/run', () => {
        it('should queue an execution', async () => {
            const mockSession = { id: 'session-123', language: 'python', source_code: 'print(1)' };
            const mockExecution = { id: 'exec-456', status: 'QUEUED' };

            Session.findByPk.mockResolvedValue(mockSession);
            Execution.create.mockResolvedValue(mockExecution);
            executionQueue.add.mockResolvedValue({});

            const res = await request(app).post('/api/code-sessions/session-123/run');

            expect(res.statusCode).toEqual(200);
            expect(res.body).toEqual({
                execution_id: 'exec-456',
                status: 'QUEUED',
            });
            expect(executionQueue.add).toHaveBeenCalled();
        });
    });
});
