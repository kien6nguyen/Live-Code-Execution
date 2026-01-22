const { runCode } = require('../../src/queue/index');
const { Execution } = require('../../src/models');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Mock dependencies
jest.mock('../../src/models', () => ({
    Execution: {
        findByPk: jest.fn(),
        update: jest.fn(),
    },
}));

jest.mock('bullmq', () => ({
    Queue: jest.fn(),
    Worker: jest.fn(),
}));

jest.mock('ioredis', () => jest.fn());

jest.mock('child_process', () => ({
    spawn: jest.fn(),
    spawnSync: jest.fn(),
}));

jest.mock('fs', () => ({
    existsSync: jest.fn(),
    mkdirSync: jest.fn(),
    writeFileSync: jest.fn(),
    unlinkSync: jest.fn(),
}));

describe('Queue runCode', () => {
    let mockExecution;
    let mockChild;

    beforeEach(() => {
        jest.clearAllMocks();

        mockExecution = {
            id: 'test-id',
            update: jest.fn().mockResolvedValue(true),
        };

        Execution.findByPk.mockResolvedValue(mockExecution);

        mockChild = {
            stdout: { on: jest.fn() },
            stderr: { on: jest.fn() },
            on: jest.fn(),
            kill: jest.fn(),
        };

        spawn.mockReturnValue(mockChild);
        fs.existsSync.mockReturnValue(true);
    });

    const flushPromises = () => new Promise(resolve => {
        const { setImmediate } = jest.requireActual('timers');
        setImmediate(resolve);
    });

    it('should run python code successfully', async () => {
        const job = {
            data: {
                execution_id: 'test-id',
                language: 'python',
                source_code: 'print("hello")',
            },
        };

        const runPromise = runCode(job);

        // Wait for async parts before spawn
        await flushPromises();

        // Simulate process completion
        const closeCall = mockChild.on.mock.calls.find(call => call[0] === 'close');
        if (!closeCall) throw new Error('Close callback not found');
        const closeCallback = closeCall[1];
        await closeCallback(0);

        await runPromise;

        expect(Execution.findByPk).toHaveBeenCalledWith('test-id');
        expect(mockExecution.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'RUNNING' }));
        expect(spawn).toHaveBeenCalledWith(expect.stringMatching(/python/), expect.any(Array));
        expect(mockExecution.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'COMPLETED' }));
    });

    it('should handle compilation failure for cpp', async () => {
        spawnSync.mockReturnValue({ status: 1, stderr: Buffer.from('compile error') });

        const job = {
            data: {
                execution_id: 'test-id',
                language: 'cpp',
                source_code: 'int main() { return 0; }',
            },
        };

        await runCode(job);

        expect(spawnSync).toHaveBeenCalled();
        expect(mockExecution.update).toHaveBeenCalledWith(expect.objectContaining({
            status: 'FAILED',
            stderr: 'compile error',
        }));
    });

    it('should handle timeout', async () => {
        jest.useFakeTimers();

        const job = {
            data: {
                execution_id: 'test-id',
                language: 'python',
                source_code: 'while True: pass',
            },
        };

        const runPromise = runCode(job);

        await flushPromises();

        // Trigger timeout
        jest.runAllTimers();
        // Sometimes needed to trigger the resolve in the next tick
        await flushPromises();

        await runPromise;

        expect(mockChild.kill).toHaveBeenCalledWith('SIGKILL');
        expect(mockExecution.update).toHaveBeenCalledWith(expect.objectContaining({
            status: 'TIMEOUT',
        }));

        jest.useRealTimers();
    }, 10000);

    it('should handle unsupported language', async () => {
        const job = {
            data: {
                execution_id: 'test-id',
                language: 'invalid',
                source_code: 'some code',
            },
        };

        await runCode(job);

        expect(mockExecution.update).toHaveBeenCalledWith(expect.objectContaining({
            status: 'FAILED',
            stderr: 'Unsupported language',
        }));
    });
});
