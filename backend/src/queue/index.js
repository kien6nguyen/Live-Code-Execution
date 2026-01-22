const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const { Execution } = require('../models');
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const redisConnection = new IORedis({
    host: process.env.REDIS_HOST || 'localhost',
    port: process.env.REDIS_PORT || 6379,
    maxRetriesPerRequest: null,
});

const executionQueue = new Queue('live-simulation-queue', { connection: redisConnection });

const MAX_STDOUT_LENGTH = 100000; // Giới hạn 100KB output

const runCode = async (job) => {
    const { execution_id, language, source_code } = job.data;
    const execution = await Execution.findByPk(execution_id);

    if (!execution) return;

    await execution.update({ status: 'RUNNING', startedAt: new Date() });

    return new Promise(async (resolve) => {
        const startTime = Date.now();
        let stdout = '';
        let stderr = '';
        const tempDir = path.join(__dirname, '../../temp');
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

        const filenameUniq = crypto.randomUUID();
        let child;
        let filePath;
        let outPath;
        let javaClassName;

        try {
            if (language === 'python') {
                const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
                filePath = path.join(tempDir, `${filenameUniq}.py`);
                fs.writeFileSync(filePath, source_code);
                // Giới hạn RAM cho Python 128MB
                child = spawn(pythonCmd, ['-X', 'max_mem=128M', filePath]);
            } else if (language === 'javascript') {
                filePath = path.join(tempDir, `${filenameUniq}.js`);
                fs.writeFileSync(filePath, source_code);
                // Giới hạn RAM cho Node 128MB
                child = spawn('node', ['--max-old-space-size=128', filePath]);
            } else if (language === 'cpp') {
                const compiler = 'g++';
                filePath = path.join(tempDir, `${filenameUniq}.cpp`);
                outPath = path.join(tempDir, `${filenameUniq}.out${process.platform === 'win32' ? '.exe' : ''}`);
                fs.writeFileSync(filePath, source_code);

                const compileResult = spawnSync(compiler, [filePath, '-o', outPath], { timeout: 10000 });
                if (compileResult.status !== 0) {
                    await execution.update({
                        status: 'FAILED',
                        stderr: compileResult.stderr?.toString() || 'Compilation timed out or failed',
                        execution_time_ms: 0,
                        completedAt: new Date(),
                    });
                    cleanupFiles(filePath, outPath);
                    return resolve();
                }
                child = spawn(outPath);
            } else if (language === 'java') {
                javaClassName = "Main_" + filenameUniq.replace(/-/g, '_');
                const javaSource = source_code.replace(/public\s+class\s+\w+/, `public class ${javaClassName}`);
                filePath = path.join(tempDir, `${javaClassName}.java`);
                fs.writeFileSync(filePath, javaSource);

                const compileResult = spawnSync('javac', [filePath], { timeout: 10000 });
                if (compileResult.status !== 0) {
                    await execution.update({
                        status: 'FAILED',
                        stderr: compileResult.stderr?.toString() || 'Java Compilation timed out',
                        execution_time_ms: 0,
                        completedAt: new Date(),
                    });
                    cleanupFiles(filePath);
                    return resolve();
                }
                // Giới hạn RAM cho Java 128MB (-Xmx128m)
                child = spawn('java', ['-Xmx128m', '-cp', tempDir, javaClassName]);
            } else {
                await execution.update({ status: 'FAILED', stderr: 'Unsupported language' });
                return resolve();
            }

            const timeout = setTimeout(() => {
                child.kill('SIGKILL'); // Giết ngay lập tức
                execution.update({
                    status: 'TIMEOUT',
                    stdout: stdout.substring(0, MAX_STDOUT_LENGTH),
                    stderr: stderr + '\n[Security Alert] Execution timed out (15s limit). This may be due to an infinite loop.',
                    execution_time_ms: Date.now() - startTime,
                    completedAt: new Date(),
                });
                cleanupFiles(filePath, outPath, tempDir, javaClassName);
                resolve();
            }, 15000);

            child.stdout.on('data', (data) => {
                if (stdout.length < MAX_STDOUT_LENGTH) {
                    stdout += data.toString();
                } else if (!stdout.endsWith('... [Output truncated]')) {
                    stdout += '\n... [Output truncated due to excessive printing]';
                    child.kill('SIGKILL'); // Chặn luôn nếu in ra quá nhiều
                }
            });

            child.stderr.on('data', (data) => { stderr += data.toString(); });

            child.on('close', async (code) => {
                clearTimeout(timeout);
                const endTime = Date.now();
                await execution.update({
                    status: code === 0 || code === null ? 'COMPLETED' : 'FAILED',
                    stdout: stdout.substring(0, MAX_STDOUT_LENGTH),
                    stderr,
                    execution_time_ms: endTime - startTime,
                    completedAt: new Date(),
                });
                cleanupFiles(filePath, outPath, tempDir, javaClassName);
                resolve();
            });
        } catch (err) {
            await execution.update({ status: 'FAILED', stderr: err.message });
            cleanupFiles(filePath, outPath, tempDir, javaClassName);
            resolve();
        }
    });
};

function cleanupFiles(filePath, outPath, tempDir, javaClassName) {
    try {
        if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
        if (outPath && fs.existsSync(outPath)) fs.unlinkSync(outPath);
        if (javaClassName && tempDir) {
            const classFile = path.join(tempDir, `${javaClassName}.class`);
            if (fs.existsSync(classFile)) fs.unlinkSync(classFile);
        }
    } catch (e) { console.error("Cleanup error:", e); }
}

const executionWorker = new Worker('live-simulation-queue', runCode, { connection: redisConnection });

module.exports = { executionQueue, executionWorker, runCode, cleanupFiles };
