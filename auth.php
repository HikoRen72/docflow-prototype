<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

class MailConfigurationException extends RuntimeException
{
}

function respond(int $status, array $data): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_SLASHES);
    exit;
}

function configuredAccounts(): array
{
    $accountFile = getenv('DOCFLOW_DEMO_MODE') === '1' ? 'demo-accounts.php' : 'accounts.php';
    $accounts = require __DIR__ . DIRECTORY_SEPARATOR . $accountFile;
    if (!is_array($accounts)) {
        throw new RuntimeException('The accounts configuration is invalid.');
    }
    return $accounts;
}

function storageFile(): string
{
    $configuredDirectory = getenv('DOCFLOW_DATA_DIR');
    $directory = $configuredDirectory !== false && $configuredDirectory !== ''
        ? $configuredDirectory
        : dirname(__DIR__) . DIRECTORY_SEPARATOR . 'docflow-private';

    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new RuntimeException('Could not create the private data directory.');
    }
    return $directory . DIRECTORY_SEPARATOR . 'users.json';
}

function defaultUsers(): array
{
    $users = [];
    foreach (configuredAccounts() as $username => $account) {
        if (!is_string($username) || !is_array($account)) {
            throw new RuntimeException('An account entry is invalid.');
        }
        $users[$username] = [
            'username' => $username,
            'passwordHash' => password_hash('1234', PASSWORD_DEFAULT),
            'name' => (string)($account['name'] ?? $username),
            'roleKey' => (string)($account['roleKey'] ?? ''),
            'role' => (string)($account['role'] ?? ''),
            'email' => trim((string)($account['email'] ?? '')),
            'resetTokenHash' => null,
            'resetExpiresAt' => null,
        ];
    }
    return $users;
}

function withUsers(callable $callback, bool $save = false): mixed
{
    $handle = fopen(storageFile(), 'c+');
    if ($handle === false) {
        throw new RuntimeException('Could not open private account storage.');
    }

    try {
        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('Could not lock private account storage.');
        }

        rewind($handle);
        $contents = stream_get_contents($handle);
        $isNew = $contents === false || trim($contents) === '';
        if ($isNew) {
            $users = defaultUsers();
        } else {
            $users = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
            if (!is_array($users)) {
                throw new RuntimeException('Private account data is invalid.');
            }
        }

        foreach (configuredAccounts() as $username => $account) {
            if (!isset($users[$username])) {
                $users[$username] = defaultUsers()[$username];
            } elseif (!empty($account['email'])) {
                $users[$username]['email'] = trim((string)$account['email']);
            }
        }

        $result = $callback($users);
        if ($save || $isNew) {
            $json = json_encode($users, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
            rewind($handle);
            if (!ftruncate($handle, 0) || fwrite($handle, $json) === false || !fflush($handle)) {
                throw new RuntimeException('Could not save private account data.');
            }
        }
        flock($handle, LOCK_UN);
        return $result;
    } finally {
        fclose($handle);
    }
}

function smtpRead($socket, array $expectedCodes): string
{
    $response = '';
    do {
        $line = fgets($socket, 515);
        if ($line === false) {
            throw new RuntimeException('The Gmail SMTP server closed the connection.');
        }
        $response .= $line;
    } while (strlen($line) >= 4 && $line[3] === '-');

    $code = (int)substr($response, 0, 3);
    if (!in_array($code, $expectedCodes, true)) {
        throw new RuntimeException('Gmail SMTP returned an unexpected response: ' . trim($response));
    }
    return $response;
}

function smtpCommand($socket, string $command, array $expectedCodes): string
{
    if (fwrite($socket, $command . "\r\n") === false) {
        throw new RuntimeException('Could not write to the Gmail SMTP server.');
    }
    return smtpRead($socket, $expectedCodes);
}

function sendResetEmail(string $recipient, string $link): void
{
    $sender = getenv('DOCFLOW_SMTP_USER');
    $appPassword = getenv('DOCFLOW_SMTP_APP_PASSWORD');
    if ($sender === false || $sender === '' || $appPassword === false || $appPassword === '') {
        throw new MailConfigurationException(
            'Reset email is not set up on this computer yet. Sign-in still works. Double-click Configure DocFlow Email.bat, then restart DocFlow to enable reset emails.'
        );
    }
    if (filter_var($sender, FILTER_VALIDATE_EMAIL) === false || filter_var($recipient, FILTER_VALIDATE_EMAIL) === false) {
        throw new MailConfigurationException('Check the sender and account email addresses in your PHP configuration.');
    }

    $socket = stream_socket_client('tcp://smtp.gmail.com:587', $errorCode, $errorMessage, 15);
    if ($socket === false) {
        throw new RuntimeException('Could not connect to Gmail SMTP: ' . $errorMessage, $errorCode);
    }
    stream_set_timeout($socket, 15);

    try {
        smtpRead($socket, [220]);
        smtpCommand($socket, 'EHLO localhost', [250]);
        smtpCommand($socket, 'STARTTLS', [220]);
        if (stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT) !== true) {
            throw new RuntimeException('Could not establish TLS with Gmail SMTP.');
        }

        smtpCommand($socket, 'EHLO localhost', [250]);
        smtpCommand($socket, 'AUTH LOGIN', [334]);
        smtpCommand($socket, base64_encode($sender), [334]);
        smtpCommand($socket, base64_encode(str_replace(' ', '', $appPassword)), [235]);
        smtpCommand($socket, 'MAIL FROM:<' . $sender . '>', [250]);
        smtpCommand($socket, 'RCPT TO:<' . $recipient . '>', [250, 251]);
        smtpCommand($socket, 'DATA', [354]);

        $subject = 'DocFlow password reset';
        $body = "We received a request to reset your DocFlow password.\r\n\r\n"
            . "Open this one-time link within 45 minutes:\r\n" . $link . "\r\n\r\n"
            . "If you did not request this, you can ignore this email.";
        $message = 'From: DocFlow <' . $sender . ">\r\n"
            . 'To: <' . $recipient . ">\r\n"
            . 'Subject: ' . $subject . "\r\n"
            . "MIME-Version: 1.0\r\n"
            . "Content-Type: text/plain; charset=UTF-8\r\n"
            . "Content-Transfer-Encoding: 8bit\r\n\r\n"
            . $body;
        $message = preg_replace('/(?m)^\./', '..', $message);
        if (fwrite($socket, $message . "\r\n.\r\n") === false) {
            throw new RuntimeException('Could not send the reset email.');
        }
        smtpRead($socket, [250]);
        smtpCommand($socket, 'QUIT', [221]);
    } finally {
        fclose($socket);
    }
}

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        respond(405, ['error' => 'Method not allowed.']);
    }

    $input = json_decode((string)file_get_contents('php://input'), true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($input) || !isset($input['action'])) {
        respond(400, ['error' => 'Invalid request.']);
    }

    if ($input['action'] === 'login') {
        $username = trim((string)($input['username'] ?? ''));
        $password = (string)($input['password'] ?? '');
        $user = withUsers(static function (array &$users) use ($username, $password): ?array {
            if (!isset($users[$username]) || !password_verify($password, $users[$username]['passwordHash'])) {
                return null;
            }
            return [
                'username' => $users[$username]['username'],
                'name' => $users[$username]['name'],
                'roleKey' => $users[$username]['roleKey'],
                'role' => $users[$username]['role'],
            ];
        });
        if ($user === null) {
            respond(401, ['error' => 'Invalid username or password.']);
        }
        respond(200, ['user' => $user]);
    }

    if ($input['action'] === 'forgot-password') {
        $username = trim((string)($input['username'] ?? ''));
        $resetToken = bin2hex(random_bytes(32));
        $email = withUsers(static function (array &$users) use ($username, $resetToken): ?string {
            if (!isset($users[$username]) || filter_var($users[$username]['email'], FILTER_VALIDATE_EMAIL) === false) {
                return null;
            }
            $users[$username]['resetTokenHash'] = hash('sha256', $resetToken);
            $users[$username]['resetExpiresAt'] = time() + 2700;
            return $users[$username]['email'];
        }, true);

        if ($email !== null) {
            $baseUrl = rtrim((string)(getenv('DOCFLOW_BASE_URL') ?: 'http://localhost:8000'), '/');
            if (filter_var($baseUrl, FILTER_VALIDATE_URL) === false || !in_array(parse_url($baseUrl, PHP_URL_SCHEME), ['http', 'https'], true)) {
                throw new RuntimeException('DOCFLOW_BASE_URL must be an http or https URL.');
            }
            $link = $baseUrl . '/reset-password.html?token=' . rawurlencode($resetToken);
            sendResetEmail($email, $link);
        }
        respond(200, ['message' => 'If that account has a registered email address, a reset link will be sent shortly.']);
    }

    if ($input['action'] === 'reset-password') {
        $token = (string)($input['token'] ?? '');
        $password = (string)($input['password'] ?? '');
        if (strlen($password) < 12) {
            respond(422, ['error' => 'Use a password with at least 12 characters.']);
        }
        if (!preg_match('/^[a-f0-9]{64}$/', $token)) {
            respond(400, ['error' => 'This reset link is invalid or has expired. Request a new link.']);
        }

        $updated = withUsers(static function (array &$users) use ($token, $password): bool {
            $tokenHash = hash('sha256', $token);
            foreach ($users as &$user) {
                if (
                    is_string($user['resetTokenHash'] ?? null)
                    && hash_equals($user['resetTokenHash'], $tokenHash)
                    && (int)($user['resetExpiresAt'] ?? 0) >= time()
                ) {
                    $user['passwordHash'] = password_hash($password, PASSWORD_DEFAULT);
                    $user['resetTokenHash'] = null;
                    $user['resetExpiresAt'] = null;
                    return true;
                }
            }
            unset($user);
            return false;
        }, true);
        if (!$updated) {
            respond(400, ['error' => 'This reset link is invalid or has expired. Request a new link.']);
        }
        respond(200, ['message' => 'Password updated.']);
    }

    respond(400, ['error' => 'Unknown action.']);
} catch (JsonException $error) {
    respond(400, ['error' => 'Invalid JSON request.']);
} catch (MailConfigurationException $error) {
    respond(503, ['error' => $error->getMessage()]);
} catch (Throwable $error) {
    error_log('DocFlow authentication error: ' . $error->getMessage());
    respond(500, ['error' => 'The request could not be completed. Check the local PHP setup and server log.']);
}
