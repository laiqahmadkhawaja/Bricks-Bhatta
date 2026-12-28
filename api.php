<?php
declare(strict_types=1);

session_start();
require_once __DIR__ . '/config.php';

$action = $_GET['action'] ?? '';
$publicActions = ['check_auth', 'login_pin', 'logout_pin'];

try {
    $db = getDB();

    if (!in_array($action, $publicActions, true) && empty($_SESSION['bhatta_auth'])) {
        jsonResponse(['ok' => false, 'auth_required' => true, 'error' => 'براہ کرم پہلے پن کوڈ درج کریں۔'], 401);
    }

    switch ($action) {
        case 'check_auth': {
            $settings = $db->query("SELECT kiln_name, owner_name, phone FROM settings WHERE id = 1")->fetch();
            jsonResponse([
                'ok' => true,
                'authenticated' => !empty($_SESSION['bhatta_auth']),
                'settings' => $settings
            ]);
        }

        case 'login_pin': {
            $in = getJsonInput();
            $pin = trim((string)($in['pin'] ?? ''));
            $realPin = (string)$db->query("SELECT pin_code FROM settings WHERE id = 1")->fetchColumn();
            if ($pin !== '' && hash_equals($realPin, $pin)) {
                $_SESSION['bhatta_auth'] = true;
                jsonResponse(['ok' => true, 'message' => 'خوش آمدید!']);
            }
            jsonResponse(['ok' => false, 'error' => 'غلط پن کوڈ! دوبارہ کوشش کریں۔'], 401);
        }

        case 'logout_pin': {
            $_SESSION['bhatta_auth'] = false;
            unset($_SESSION['bhatta_auth']);
            jsonResponse(['ok' => true, 'message' => 'ایپ لاک ہو گئی۔']);
        }

        case 'dashboard': {
            $settings = $db->query("SELECT * FROM settings WHERE id = 1")->fetch();
            $stock = $db->query("SELECT * FROM brick_stock ORDER BY id ASC")->fetchAll();

            $todaySales = $db->query("SELECT COALESCE(SUM(total_amount),0) AS total, COALESCE(SUM(paid_amount),0) AS cash FROM sales WHERE sale_date = CURDATE()")->fetch();
            $todayExpenses = $db->query("SELECT COALESCE(SUM(amount),0) AS total FROM expenses WHERE expense_date = CURDATE()")->fetchColumn();
            $totalReceivable = $db->query("SELECT COALESCE(SUM(balance),0) FROM customers")->fetchColumn();

            $workersSummary = $db->query("SELECT COALESCE(SUM(peshgi_balance),0) AS total_peshgi, COALESCE(SUM(GREATEST(0, earned_balance - peshgi_balance)),0) AS total_payable FROM workers")->fetch();

            $totalSalesPaid = $db->query("SELECT COALESCE(SUM(paid_amount),0) FROM sales")->fetchColumn();
            $totalCustPayments = $db->query("SELECT COALESCE(SUM(amount),0) FROM customer_payments")->fetchColumn();
            $totalExpAll = $db->query("SELECT COALESCE(SUM(amount),0) FROM expenses")->fetchColumn();
            $totalWorkerCashOut = $db->query("SELECT COALESCE(SUM(amount),0) FROM worker_transactions WHERE tx_type IN ('peshgi','salary_paid')")->fetchColumn();
            $totalReturnCashOut = $db->query("SELECT COALESCE(SUM(cash_refund),0) FROM sales_returns")->fetchColumn();

            $openingCash = (float)($settings['opening_cash'] ?? 0);
            $cashInHand = $openingCash + (float)$totalSalesPaid + (float)$totalCustPayments - (float)$totalExpAll - (float)$totalWorkerCashOut - (float)$totalReturnCashOut;

            $monthStart = date('Y-m-01');
            $monthlySales = $db->prepare("SELECT COALESCE(SUM(total_amount),0) FROM sales WHERE sale_date >= ?");
            $monthlySales->execute([$monthStart]);
            $mReturns = $db->prepare("SELECT COALESCE(SUM(total_amount),0) FROM sales_returns WHERE return_date >= ?");
            $mReturns->execute([$monthStart]);
            $mSales = (float)$monthlySales->fetchColumn() - (float)$mReturns->fetchColumn();

            $monthlyExp = $db->prepare("SELECT COALESCE(SUM(amount),0) FROM expenses WHERE expense_date >= ?");
            $monthlyExp->execute([$monthStart]);
            $mExp = (float)$monthlyExp->fetchColumn();

            $monthlyLabor = $db->prepare("SELECT COALESCE(SUM(amount),0) FROM worker_transactions WHERE tx_type IN ('peshgi','salary_paid') AND tx_date >= ?");
            $monthlyLabor->execute([$monthStart]);
            $mLabor = (float)$monthlyLabor->fetchColumn();

            $recentSql = "
                (SELECT 'sale' AS kind, CONCAT('فروخت: ', customer_name, ' (', FORMAT(quantity,0), ' ', grade_label, ')') AS title, total_amount AS amount, sale_date AS dt, created_at FROM sales)
                UNION ALL
                (SELECT 'expense' AS kind, CONCAT('خرچہ: ', category, ' - ', title) AS title, amount, expense_date AS dt, created_at FROM expenses)
                UNION ALL
                (SELECT 'production' AS kind, CONCAT(IF(type='pather','کچی اینٹ تیاری: ','نکاسی: '), FORMAT(quantity,0), ' اینٹیں') AS title, 0 AS amount, entry_date AS dt, created_at FROM production_logs)
                UNION ALL
                (SELECT 'worker' AS kind, CONCAT(IF(tx_type='peshgi','پیشگی: ',IF(tx_type='salary_paid','تنخواہ ادائیگی: ','کام: ')), w.name) AS title, wt.amount, wt.tx_date AS dt, wt.created_at FROM worker_transactions wt JOIN workers w ON w.id = wt.worker_id)
                ORDER BY created_at DESC LIMIT 10
            ";
            $recent = $db->query($recentSql)->fetchAll();

            jsonResponse([
                'ok' => true,
                'settings' => $settings,
                'stock' => $stock,
                'summary' => [
                    'today_sales_total' => (float)$todaySales['total'],
                    'today_sales_cash' => (float)$todaySales['cash'],
                    'today_expenses' => (float)$todayExpenses,
                    'total_receivable' => (float)$totalReceivable,
                    'total_peshgi' => (float)$workersSummary['total_peshgi'],
                    'total_worker_payable' => (float)$workersSummary['total_payable'],
                    'cash_in_hand' => $cashInHand,
                    'monthly_sales' => $mSales,
                    'monthly_expenses' => $mExp,
                    'monthly_labor' => $mLabor,
                    'monthly_profit' => $mSales - ($mExp + $mLabor),
                ],
                'recent_activity' => $recent,
            ]);
        }

        case 'sales': {
            $sales = $db->query("SELECT * FROM sales ORDER BY sale_date DESC, id DESC LIMIT 100")->fetchAll();
            $customers = $db->query("SELECT * FROM customers ORDER BY balance DESC, name ASC")->fetchAll();
            $stock = $db->query("SELECT * FROM brick_stock ORDER BY id ASC")->fetchAll();
            $returns = $db->query("SELECT * FROM sales_returns ORDER BY return_date DESC, id DESC LIMIT 60")->fetchAll();
            jsonResponse(['ok' => true, 'sales' => $sales, 'customers' => $customers, 'stock' => $stock, 'returns' => $returns]);
        }

        case 'add_return': {
            $in = getJsonInput();
            $saleId = !empty($in['sale_id']) ? (int)$in['sale_id'] : null;
            $customerId = !empty($in['customer_id']) ? (int)$in['customer_id'] : null;
            $customerName = trim((string)($in['customer_name'] ?? ''));
            if ($customerName === '') {
                $customerName = 'نقد گاہک';
            }
            $gradeKey = trim((string)($in['grade_key'] ?? ''));
            $quantity = (int)($in['quantity'] ?? 0);
            $rate = (float)($in['rate_per_1000'] ?? 0);
            $cashRefund = max(0.0, (float)($in['cash_refund'] ?? 0));
            $note = trim((string)($in['note'] ?? ''));
            $returnDate = !empty($in['return_date']) ? $in['return_date'] : date('Y-m-d');

            if ($gradeKey === '' || $quantity <= 0 || $rate <= 0) {
                jsonResponse(['ok' => false, 'error' => 'واپسی کے لیے اینٹ کی قسم، تعداد اور ریٹ درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $stStmt = $db->prepare("SELECT * FROM brick_stock WHERE grade_key = ? FOR UPDATE");
            $stStmt->execute([$gradeKey]);
            $stockRow = $stStmt->fetch();
            if (!$stockRow) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'اینٹ کی قسم موجود نہیں ہے۔'], 404);
            }

            $total = round(($quantity / 1000) * $rate, 2);
            if ($cashRefund > $total) {
                $cashRefund = $total;
            }
            $creditAdjust = max(0.0, round($total - $cashRefund, 2));

            if ($customerId) {
                $cRow = $db->prepare("SELECT name FROM customers WHERE id = ? FOR UPDATE");
                $cRow->execute([$customerId]);
                $foundName = $cRow->fetchColumn();
                if ($foundName) {
                    $customerName = $foundName;
                }
                if ($creditAdjust > 0) {
                    $db->prepare("UPDATE customers SET balance = GREATEST(0, balance - ?) WHERE id = ?")->execute([$creditAdjust, $customerId]);
                }
            }

            $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = ?")->execute([$quantity, $gradeKey]);
            $ins = $db->prepare("INSERT INTO sales_returns (sale_id, customer_id, customer_name, grade_key, grade_label, quantity, rate_per_1000, total_amount, cash_refund, note, return_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $ins->execute([$saleId, $customerId, $customerName, $gradeKey, $stockRow['grade_label'], $quantity, $rate, $total, $cashRefund, $note, $returnDate]);
            $returnId = (int)$db->lastInsertId();

            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'اینٹ واپسی کامیابی سے درج ہو گئی!', 'return_id' => $returnId]);
        }

        case 'add_sale': {
            $in = getJsonInput();
            $gradeKey = trim((string)($in['grade_key'] ?? ''));
            $quantity = (int)($in['quantity'] ?? 0);
            $rate = (float)($in['rate_per_1000'] ?? 0);
            $transport = (float)($in['transport_fee'] ?? 0);
            $paid = (float)($in['paid_amount'] ?? 0);
            $saleType = ($in['sale_type'] ?? 'cash') === 'credit' ? 'credit' : 'cash';
            $customerId = !empty($in['customer_id']) ? (int)$in['customer_id'] : null;
            $customerName = trim((string)($in['customer_name'] ?? ''));
            if ($customerName === '') {
                $customerName = 'نقد گاہک';
            }
            $vehicleNo = trim((string)($in['vehicle_no'] ?? ''));
            $driverName = trim((string)($in['driver_name'] ?? ''));
            $note = trim((string)($in['note'] ?? ''));
            $saleDate = !empty($in['sale_date']) ? $in['sale_date'] : date('Y-m-d');

            if ($gradeKey === '' || $quantity <= 0 || $rate <= 0) {
                jsonResponse(['ok' => false, 'error' => 'براہ کرم اینٹ کی قسم، تعداد اور ریٹ درست درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $stStmt = $db->prepare("SELECT * FROM brick_stock WHERE grade_key = ? FOR UPDATE");
            $stStmt->execute([$gradeKey]);
            $stockRow = $stStmt->fetch();

            if (!$stockRow) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'اینٹ کی قسم موجود نہیں ہے۔'], 404);
            }
            if ((int)$stockRow['quantity'] < $quantity) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => $stockRow['grade_label'] . ' کا اسٹاک کم ہے (موجود: ' . number_format((int)$stockRow['quantity']) . ')۔'], 400);
            }

            $total = round(($quantity / 1000) * $rate + $transport, 2);
            if ($saleType === 'cash') {
                $paid = $total;
            }
            if ($paid > $total) {
                $paid = $total;
            }
            $due = max(0, round($total - $paid, 2));

            if ($due > 0 && !$customerId) {
                if ($customerName === '' || $customerName === 'نقد گاہک') {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'ادھار فروخت کے لیے گاہک منتخب کریں یا نام لکھیں۔'], 400);
                }
                $cIns = $db->prepare("INSERT INTO customers (name, balance) VALUES (?, 0)");
                $cIns->execute([$customerName]);
                $customerId = (int)$db->lastInsertId();
            } elseif ($customerId) {
                $cRow = $db->prepare("SELECT name FROM customers WHERE id = ?");
                $cRow->execute([$customerId]);
                $foundName = $cRow->fetchColumn();
                if ($foundName) {
                    $customerName = $foundName;
                }
            }

            $updStock = $db->prepare("UPDATE brick_stock SET quantity = quantity - ? WHERE grade_key = ?");
            $updStock->execute([$quantity, $gradeKey]);

            if ($due > 0 && $customerId) {
                $updCust = $db->prepare("UPDATE customers SET balance = balance + ? WHERE id = ?");
                $updCust->execute([$due, $customerId]);
            }

            $insSale = $db->prepare("INSERT INTO sales (customer_id, customer_name, grade_key, grade_label, quantity, rate_per_1000, transport_fee, total_amount, paid_amount, due_amount, sale_type, vehicle_no, driver_name, note, sale_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $insSale->execute([$customerId, $customerName, $gradeKey, $stockRow['grade_label'], $quantity, $rate, $transport, $total, $paid, $due, $saleType, $vehicleNo, $driverName, $note, $saleDate]);
            $saleId = (int)$db->lastInsertId();
            $gpNo = 'GP-' . str_pad((string)$saleId, 4, '0', STR_PAD_LEFT);
            $db->prepare("UPDATE sales SET gate_pass_no = ? WHERE id = ?")->execute([$gpNo, $saleId]);

            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'فروخت کامیابی سے درج ہو گئی!', 'sale_id' => $saleId, 'gate_pass_no' => $gpNo]);
        }

        case 'add_customer': {
            $in = getJsonInput();
            $name = trim((string)($in['name'] ?? ''));
            $phone = trim((string)($in['phone'] ?? ''));
            $address = trim((string)($in['address'] ?? ''));
            $opening = max(0.0, (float)($in['opening_balance'] ?? 0));
            if ($name === '') {
                jsonResponse(['ok' => false, 'error' => 'گاہک کا نام لکھنا ضروری ہے۔'], 400);
            }
            $stmt = $db->prepare("INSERT INTO customers (name, phone, address, balance) VALUES (?, ?, ?, ?)");
            $stmt->execute([$name, $phone, $address, $opening]);
            jsonResponse(['ok' => true, 'message' => 'نیا گاہک شامل ہو گیا!']);
        }

        case 'receive_payment': {
            $in = getJsonInput();
            $customerId = (int)($in['customer_id'] ?? 0);
            $amount = (float)($in['amount'] ?? 0);
            $note = trim((string)($in['note'] ?? 'ادھار وصولی'));
            $date = !empty($in['payment_date']) ? $in['payment_date'] : date('Y-m-d');

            if ($customerId <= 0 || $amount <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست رقم درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $cStmt = $db->prepare("SELECT balance FROM customers WHERE id = ? FOR UPDATE");
            $cStmt->execute([$customerId]);
            $bal = $cStmt->fetchColumn();
            if ($bal === false) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'گاہک نہیں ملا۔'], 404);
            }

            $db->prepare("INSERT INTO customer_payments (customer_id, amount, note, payment_date) VALUES (?, ?, ?, ?)")->execute([$customerId, $amount, $note, $date]);
            $paymentId = (int)$db->lastInsertId();
            $db->prepare("UPDATE customers SET balance = GREATEST(0, balance - ?) WHERE id = ?")->execute([$amount, $customerId]);
            $db->commit();

            jsonResponse(['ok' => true, 'message' => 'رقم وصولی درج ہو گئی!', 'payment_id' => $paymentId]);
        }

        case 'production': {
            $stock = $db->query("SELECT * FROM brick_stock ORDER BY id ASC")->fetchAll();
            $logs = $db->query("SELECT p.*, w.name AS worker_name, bs.grade_label FROM production_logs p LEFT JOIN workers w ON w.id = p.worker_id LEFT JOIN brick_stock bs ON bs.grade_key = p.grade_key ORDER BY p.entry_date DESC, p.id DESC LIMIT 60")->fetchAll();
            $workers = $db->query("SELECT id, name, role, pay_type, rate FROM workers ORDER BY name ASC")->fetchAll();
            jsonResponse(['ok' => true, 'stock' => $stock, 'logs' => $logs, 'workers' => $workers]);
        }

        case 'add_production': {
            $in = getJsonInput();
            $type = ($in['type'] ?? 'pather') === 'nikasi' ? 'nikasi' : 'pather';
            $gradeKey = $type === 'pather' ? 'kachi' : trim((string)($in['grade_key'] ?? 'awwal'));
            $quantity = (int)($in['quantity'] ?? 0);
            $workerId = !empty($in['worker_id']) ? (int)$in['worker_id'] : null;
            $note = trim((string)($in['note'] ?? ''));
            $entryDate = !empty($in['entry_date']) ? $in['entry_date'] : date('Y-m-d');

            if ($quantity <= 0) {
                jsonResponse(['ok' => false, 'error' => 'اینٹوں کی تعداد درج کریں۔'], 400);
            }
            if ($type === 'nikasi' && $gradeKey === 'kachi') {
                jsonResponse(['ok' => false, 'error' => 'نکاسی کے لیے پکی اینٹ کی قسم منتخب کریں۔'], 400);
            }

            $db->beginTransaction();

            if ($type === 'pather') {
                $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = 'kachi'")->execute([$quantity]);
            } else {
                $kachiQty = (int)$db->query("SELECT quantity FROM brick_stock WHERE grade_key = 'kachi' FOR UPDATE")->fetchColumn();
                if ($kachiQty < $quantity) {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'کچی اینٹ کا اسٹاک کم ہے (موجود: ' . number_format($kachiQty) . ')۔ پہلے کچی اینٹ درج کریں۔'], 400);
                }
                $db->prepare("UPDATE brick_stock SET quantity = quantity - ? WHERE grade_key = 'kachi'")->execute([$quantity]);
                $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = ?")->execute([$quantity, $gradeKey]);
            }

            $db->prepare("INSERT INTO production_logs (type, grade_key, quantity, worker_id, note, entry_date) VALUES (?, ?, ?, ?, ?, ?)")->execute([$type, $gradeKey, $quantity, $workerId, $note, $entryDate]);

            if ($workerId) {
                $wStmt = $db->prepare("SELECT pay_type, rate FROM workers WHERE id = ? FOR UPDATE");
                $wStmt->execute([$workerId]);
                $worker = $wStmt->fetch();
                if ($worker && $worker['pay_type'] === 'piece' && (float)$worker['rate'] > 0) {
                    $earned = round(($quantity / 1000) * (float)$worker['rate'], 2);
                    $db->prepare("UPDATE workers SET earned_balance = earned_balance + ? WHERE id = ?")->execute([$earned, $workerId]);
                    $txNote = ($type === 'pather' ? 'کچی اینٹ تیاری: ' : 'نکاسی: ') . number_format($quantity) . ' اینٹیں';
                    $db->prepare("INSERT INTO worker_transactions (worker_id, tx_type, quantity, amount, note, tx_date) VALUES (?, 'work', ?, ?, ?, ?)")->execute([$workerId, $quantity, $earned, $txNote, $entryDate]);
                }
            }

            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'پیداوار کامیابی سے درج ہو گئی!']);
        }

        case 'update_stock_rate': {
            $in = getJsonInput();
            $gradeKey = trim((string)($in['grade_key'] ?? ''));
            $rate = (float)($in['default_rate_per_1000'] ?? 0);
            $hasQty = array_key_exists('quantity', $in) && $in['quantity'] !== '' && $in['quantity'] !== null;
            $qty = $hasQty ? max(0, (int)$in['quantity']) : null;
            if ($gradeKey === '' || $rate < 0) {
                jsonResponse(['ok' => false, 'error' => 'درست ریٹ یا تعداد درج کریں۔'], 400);
            }
            if ($qty !== null) {
                $db->prepare("UPDATE brick_stock SET quantity = ?, default_rate_per_1000 = ? WHERE grade_key = ?")->execute([$qty, $rate, $gradeKey]);
            } else {
                $db->prepare("UPDATE brick_stock SET default_rate_per_1000 = ? WHERE grade_key = ?")->execute([$rate, $gradeKey]);
            }
            jsonResponse(['ok' => true, 'message' => 'اسٹاک اور ریٹ اپڈیٹ ہو گیا!']);
        }

        case 'workers': {
            $workers = $db->query("SELECT * FROM workers ORDER BY id DESC")->fetchAll();
            $tx = $db->query("SELECT wt.*, w.name AS worker_name, w.role FROM worker_transactions wt JOIN workers w ON w.id = wt.worker_id ORDER BY wt.tx_date DESC, wt.id DESC LIMIT 80")->fetchAll();
            jsonResponse(['ok' => true, 'workers' => $workers, 'transactions' => $tx]);
        }

        case 'add_worker': {
            $in = getJsonInput();
            $name = trim((string)($in['name'] ?? ''));
            $role = trim((string)($in['role'] ?? 'مزدور'));
            $phone = trim((string)($in['phone'] ?? ''));
            $payType = ($in['pay_type'] ?? 'piece') === 'monthly' ? 'monthly' : 'piece';
            $rate = (float)($in['rate'] ?? 0);
            $openingPeshgi = max(0.0, (float)($in['opening_peshgi'] ?? 0));
            $openingEarned = max(0.0, (float)($in['opening_earned'] ?? 0));
            if ($name === '' || $rate <= 0) {
                jsonResponse(['ok' => false, 'error' => 'مزدور کا نام اور ریٹ/تنخواہ درج کریں۔'], 400);
            }
            $earnedInit = $openingEarned + ($payType === 'monthly' ? $rate : 0);
            $db->prepare("INSERT INTO workers (name, role, phone, pay_type, rate, peshgi_balance, earned_balance) VALUES (?, ?, ?, ?, ?, ?, ?)")->execute([$name, $role, $phone, $payType, $rate, $openingPeshgi, $earnedInit]);
            jsonResponse(['ok' => true, 'message' => 'نیا مزدور / ملازم شامل ہو گیا!']);
        }

        case 'worker_tx': {
            $in = getJsonInput();
            $workerId = (int)($in['worker_id'] ?? 0);
            $txType = $in['tx_type'] ?? '';
            $amount = (float)($in['amount'] ?? 0);
            $quantity = (int)($in['quantity'] ?? 0);
            $note = trim((string)($in['note'] ?? ''));
            $txDate = !empty($in['tx_date']) ? $in['tx_date'] : date('Y-m-d');

            if ($workerId <= 0 || !in_array($txType, ['peshgi', 'work', 'salary_paid'], true)) {
                jsonResponse(['ok' => false, 'error' => 'غلط اندراج۔'], 400);
            }

            $db->beginTransaction();
            $wStmt = $db->prepare("SELECT * FROM workers WHERE id = ? FOR UPDATE");
            $wStmt->execute([$workerId]);
            $w = $wStmt->fetch();
            if (!$w) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'مزدور نہیں ملا۔'], 404);
            }

            $txId = null;
            if ($txType === 'peshgi') {
                if ($amount <= 0) {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'پیشگی کی رقم درج کریں۔'], 400);
                }
                $db->prepare("UPDATE workers SET peshgi_balance = peshgi_balance + ? WHERE id = ?")->execute([$amount, $workerId]);
                $db->prepare("INSERT INTO worker_transactions (worker_id, tx_type, quantity, amount, note, tx_date) VALUES (?, 'peshgi', 0, ?, ?, ?)")->execute([$workerId, $amount, $note ?: 'پیشگی رقم', $txDate]);
                $txId = (int)$db->lastInsertId();
            } elseif ($txType === 'work') {
                if ($amount <= 0 && $quantity > 0 && (float)$w['rate'] > 0) {
                    $amount = round(($quantity / 1000) * (float)$w['rate'], 2);
                }
                if ($amount <= 0) {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'کام کی رقم یا تعداد درج کریں۔'], 400);
                }
                $db->prepare("UPDATE workers SET earned_balance = earned_balance + ? WHERE id = ?")->execute([$amount, $workerId]);
                $db->prepare("INSERT INTO worker_transactions (worker_id, tx_type, quantity, amount, note, tx_date) VALUES (?, 'work', ?, ?, ?, ?)")->execute([$workerId, $quantity, $amount, $note ?: 'مزدوری / ماہانہ تنخواہ', $txDate]);
                $txId = (int)$db->lastInsertId();
            } elseif ($txType === 'salary_paid') {
                $earned = (float)$w['earned_balance'];
                $peshgi = (float)$w['peshgi_balance'];
                $offset = min($earned, $peshgi);
                $earned -= $offset;
                $peshgi -= $offset;

                if ($amount < 0) {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'درست رقم درج کریں۔'], 400);
                }
                if ($amount <= $earned) {
                    $earned -= $amount;
                } else {
                    $excess = $amount - $earned;
                    $earned = 0;
                    $peshgi += $excess;
                }

                $db->prepare("UPDATE workers SET earned_balance = ?, peshgi_balance = ? WHERE id = ?")->execute([$earned, $peshgi, $workerId]);
                if ($amount > 0) {
                    $db->prepare("INSERT INTO worker_transactions (worker_id, tx_type, quantity, amount, note, tx_date) VALUES (?, 'salary_paid', 0, ?, ?, ?)")->execute([$workerId, $amount, $note ?: 'تنخواہ کی ادائیگی', $txDate]);
                    $txId = (int)$db->lastInsertId();
                }
            }

            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'مزدور کا حساب اپڈیٹ ہو گیا!', 'tx_id' => $txId]);
        }

        case 'expenses': {
            $expenses = $db->query("SELECT * FROM expenses ORDER BY expense_date DESC, id DESC LIMIT 100")->fetchAll();
            $byCat = $db->query("SELECT category, COALESCE(SUM(amount),0) AS total FROM expenses GROUP BY category ORDER BY total DESC")->fetchAll();
            jsonResponse(['ok' => true, 'expenses' => $expenses, 'by_category' => $byCat]);
        }

        case 'add_expense': {
            $in = getJsonInput();
            $category = trim((string)($in['category'] ?? 'دیگر'));
            $title = trim((string)($in['title'] ?? ''));
            $amount = (float)($in['amount'] ?? 0);
            $note = trim((string)($in['note'] ?? ''));
            $date = !empty($in['expense_date']) ? $in['expense_date'] : date('Y-m-d');

            if ($title === '' || $amount <= 0) {
                jsonResponse(['ok' => false, 'error' => 'خرچے کی تفصیل اور رقم درج کریں۔'], 400);
            }
            $db->prepare("INSERT INTO expenses (category, title, amount, note, expense_date) VALUES (?, ?, ?, ?, ?)")->execute([$category, $title, $amount, $note, $date]);
            jsonResponse(['ok' => true, 'message' => 'خرچہ درج ہو گیا!']);
        }

        case 'roznamcha': {
            $sql = "
                (SELECT 'in' AS flow, CONCAT('اینٹ فروخت: ', customer_name, ' (', FORMAT(quantity,0), ' ', grade_label, ')') AS title, paid_amount AS amount, sale_date AS dt, created_at FROM sales WHERE paid_amount > 0)
                UNION ALL
                (SELECT 'in' AS flow, CONCAT('ادھار وصولی: ', c.name) AS title, cp.amount, cp.payment_date AS dt, cp.created_at FROM customer_payments cp JOIN customers c ON c.id = cp.customer_id)
                UNION ALL
                (SELECT 'out' AS flow, CONCAT('خرچہ (', category, '): ', title) AS title, amount, expense_date AS dt, created_at FROM expenses)
                UNION ALL
                (SELECT 'out' AS flow, CONCAT(IF(wt.tx_type='peshgi','پیشگی: ','تنخواہ: '), w.name) AS title, wt.amount, wt.tx_date AS dt, wt.created_at FROM worker_transactions wt JOIN workers w ON w.id = wt.worker_id WHERE wt.tx_type IN ('peshgi','salary_paid'))
                UNION ALL
                (SELECT 'out' AS flow, CONCAT('مال واپسی کیش: ', customer_name, ' (', FORMAT(quantity,0), ' ', grade_label, ')') AS title, cash_refund AS amount, return_date AS dt, created_at FROM sales_returns WHERE cash_refund > 0)
                ORDER BY dt DESC, created_at DESC LIMIT 100
            ";
            $entries = $db->query($sql)->fetchAll();
            jsonResponse(['ok' => true, 'entries' => $entries]);
        }

        case 'customer_khata': {
            $id = (int)($_GET['id'] ?? 0);
            $cust = $db->prepare("SELECT * FROM customers WHERE id = ?");
            $cust->execute([$id]);
            $customer = $cust->fetch();
            if (!$customer) {
                jsonResponse(['ok' => false, 'error' => 'گاہک نہیں ملا۔'], 404);
            }
            $settings = $db->query("SELECT * FROM settings WHERE id = 1")->fetch();

            $sql = "
                (SELECT id, 'sale' AS kind, sale_date AS dt, created_at, CONCAT('فروخت: ', FORMAT(quantity,0), ' ', grade_label, IF(gate_pass_no!='', CONCAT(' (', gate_pass_no, ')'), '')) AS title, total_amount AS debit, paid_amount AS credit FROM sales WHERE customer_id = ?)
                UNION ALL
                (SELECT id, 'payment' AS kind, payment_date AS dt, created_at, CONCAT('رقم وصولی: ', COALESCE(NULLIF(note,''), 'نقد')) AS title, 0 AS debit, amount AS credit FROM customer_payments WHERE customer_id = ?)
                UNION ALL
                (SELECT id, 'return' AS kind, return_date AS dt, created_at, CONCAT('مال واپسی: ', FORMAT(quantity,0), ' ', grade_label) AS title, 0 AS debit, (total_amount - cash_refund) AS credit FROM sales_returns WHERE customer_id = ?)
                UNION ALL
                (SELECT id, 'adjust' AS kind, adj_date AS dt, created_at, CONCAT('بیلنس ایڈجسٹمنٹ: ', COALESCE(NULLIF(note,''), 'دستی درستگی')) AS title, IF(diff > 0, diff, 0) AS debit, IF(diff < 0, ABS(diff), 0) AS credit FROM balance_adjustments WHERE entity_type = 'customer' AND entity_id = ?)
                ORDER BY dt ASC, created_at ASC, id ASC
            ";
            $stmt = $db->prepare($sql);
            $stmt->execute([$id, $id, $id, $id]);
            $rows = $stmt->fetchAll();

            $running = 0.0;
            $totalDebit = 0.0;
            $totalCredit = 0.0;
            foreach ($rows as &$r) {
                $d = (float)$r['debit'];
                $c = (float)$r['credit'];
                $totalDebit += $d;
                $totalCredit += $c;
                $running += ($d - $c);
                $r['running_balance'] = round($running, 2);
            }
            unset($r);

            jsonResponse([
                'ok' => true,
                'settings' => $settings,
                'customer' => $customer,
                'entries' => array_reverse($rows),
                'totals' => ['debit' => $totalDebit, 'credit' => $totalCredit, 'balance' => (float)$customer['balance']]
            ]);
        }

        case 'worker_khata': {
            $id = (int)($_GET['id'] ?? 0);
            $wStmt = $db->prepare("SELECT * FROM workers WHERE id = ?");
            $wStmt->execute([$id]);
            $worker = $wStmt->fetch();
            if (!$worker) {
                jsonResponse(['ok' => false, 'error' => 'مزدور نہیں ملا۔'], 404);
            }
            $settings = $db->query("SELECT * FROM settings WHERE id = 1")->fetch();
            $tStmt = $db->prepare("SELECT * FROM worker_transactions WHERE worker_id = ? ORDER BY tx_date ASC, id ASC");
            $tStmt->execute([$id]);
            $rows = $tStmt->fetchAll();

            $running = 0.0;
            $totalEarned = 0.0;
            $totalPaid = 0.0;
            foreach ($rows as &$r) {
                $amt = (float)$r['amount'];
                if ($r['tx_type'] === 'work') {
                    $totalEarned += $amt;
                    $running += $amt;
                } else {
                    $totalPaid += $amt;
                    $running -= $amt;
                }
                $r['running_balance'] = round($running, 2);
            }
            unset($r);

            jsonResponse([
                'ok' => true,
                'settings' => $settings,
                'worker' => $worker,
                'entries' => array_reverse($rows),
                'totals' => [
                    'earned' => $totalEarned,
                    'paid' => $totalPaid,
                    'net' => (float)$worker['earned_balance'] - (float)$worker['peshgi_balance']
                ]
            ]);
        }

        case 'receipt': {
            $type = $_GET['type'] ?? '';
            $id = (int)($_GET['id'] ?? 0);
            $settings = $db->query("SELECT * FROM settings WHERE id = 1")->fetch();
            if ($type === 'sale') {
                $st = $db->prepare("SELECT s.*, c.phone AS customer_phone, c.address AS customer_address, c.balance AS customer_balance FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?");
                $st->execute([$id]);
                $row = $st->fetch();
            } elseif ($type === 'payment') {
                $st = $db->prepare("SELECT cp.*, c.name AS customer_name, c.phone AS customer_phone, c.balance AS current_balance FROM customer_payments cp JOIN customers c ON c.id = cp.customer_id WHERE cp.id = ?");
                $st->execute([$id]);
                $row = $st->fetch();
            } elseif ($type === 'worker_tx') {
                $st = $db->prepare("SELECT wt.*, w.name AS worker_name, w.role, w.peshgi_balance, w.earned_balance FROM worker_transactions wt JOIN workers w ON w.id = wt.worker_id WHERE wt.id = ?");
                $st->execute([$id]);
                $row = $st->fetch();
            } elseif ($type === 'return') {
                $st = $db->prepare("SELECT * FROM sales_returns WHERE id = ?");
                $st->execute([$id]);
                $row = $st->fetch();
            } else {
                $row = false;
            }
            if (!$row) {
                jsonResponse(['ok' => false, 'error' => 'رسید کا ریکارڈ نہیں ملا۔'], 404);
            }
            jsonResponse(['ok' => true, 'settings' => $settings, 'type' => $type, 'record' => $row]);
        }

        case 'account_khata': {
            $id = (int)($_GET['id'] ?? 0);
            $aStmt = $db->prepare("SELECT * FROM accounts WHERE id = ?");
            $aStmt->execute([$id]);
            $account = $aStmt->fetch();
            if (!$account) {
                jsonResponse(['ok' => false, 'error' => 'اکاؤنٹ نہیں ملا۔'], 404);
            }
            $settings = $db->query("SELECT * FROM settings WHERE id = 1")->fetch();
            $tStmt = $db->prepare("SELECT * FROM account_transactions WHERE account_id = ? ORDER BY tx_date ASC, id ASC");
            $tStmt->execute([$id]);
            $rows = $tStmt->fetchAll();

            $running = (float)$account['opening_balance'];
            $totalIn = 0.0;
            $totalOut = 0.0;
            foreach ($rows as &$r) {
                $amt = (float)$r['amount'];
                if ($r['tx_type'] === 'in') {
                    $totalIn += $amt;
                    $running += $amt;
                } else {
                    $totalOut += $amt;
                    $running -= $amt;
                }
                $r['running_balance'] = round($running, 2);
            }
            unset($r);

            jsonResponse([
                'ok' => true,
                'settings' => $settings,
                'account' => $account,
                'entries' => array_reverse($rows),
                'totals' => [
                    'opening' => (float)$account['opening_balance'],
                    'in' => $totalIn,
                    'out' => $totalOut,
                    'balance' => (float)$account['balance']
                ]
            ]);
        }

        case 'accounts': {
            $accounts = $db->query("SELECT * FROM accounts ORDER BY id ASC")->fetchAll();
            $tx = $db->query("SELECT atx.*, a.name AS account_name FROM account_transactions atx JOIN accounts a ON a.id = atx.account_id ORDER BY atx.tx_date DESC, atx.id DESC LIMIT 60")->fetchAll();
            jsonResponse(['ok' => true, 'accounts' => $accounts, 'transactions' => $tx]);
        }

        case 'add_account': {
            $in = getJsonInput();
            $name = trim((string)($in['name'] ?? ''));
            $type = in_array($in['type'] ?? '', ['cash', 'bank', 'mobile'], true) ? $in['type'] : 'bank';
            $opening = (float)($in['opening_balance'] ?? 0);
            if ($name === '') {
                jsonResponse(['ok' => false, 'error' => 'اکاؤنٹ کا نام درج کریں۔'], 400);
            }
            $db->prepare("INSERT INTO accounts (name, type, opening_balance, balance) VALUES (?, ?, ?, ?)")->execute([$name, $type, $opening, $opening]);
            jsonResponse(['ok' => true, 'message' => 'نیا اکاؤنٹ شامل ہو گیا!']);
        }

        case 'account_tx': {
            $in = getJsonInput();
            $accountId = (int)($in['account_id'] ?? 0);
            $txType = ($in['tx_type'] ?? 'in') === 'out' ? 'out' : 'in';
            $amount = (float)($in['amount'] ?? 0);
            $note = trim((string)($in['note'] ?? ''));
            $date = !empty($in['tx_date']) ? $in['tx_date'] : date('Y-m-d');

            if ($accountId <= 0 || $amount <= 0) {
                jsonResponse(['ok' => false, 'error' => 'اکاؤنٹ اور درست رقم درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $aStmt = $db->prepare("SELECT balance FROM accounts WHERE id = ? FOR UPDATE");
            $aStmt->execute([$accountId]);
            $bal = $aStmt->fetchColumn();
            if ($bal === false) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'اکاؤنٹ نہیں ملا۔'], 404);
            }
            if ($txType === 'out' && (float)$bal < $amount) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'اس اکاؤنٹ میں اتنی رقم موجود نہیں ہے۔'], 400);
            }

            $delta = $txType === 'in' ? $amount : -$amount;
            $db->prepare("UPDATE accounts SET balance = balance + ? WHERE id = ?")->execute([$delta, $accountId]);
            $db->prepare("INSERT INTO account_transactions (account_id, tx_type, amount, note, tx_date) VALUES (?, ?, ?, ?, ?)")->execute([$accountId, $txType, $amount, $note ?: ($txType === 'in' ? 'رقم جمع' : 'رقم نکلوائی'), $date]);
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'اکاؤنٹ اندراج محفوظ ہو گیا!']);
        }

        case 'account_transfer': {
            $in = getJsonInput();
            $fromId = (int)($in['from_id'] ?? 0);
            $toId = (int)($in['to_id'] ?? 0);
            $amount = (float)($in['amount'] ?? 0);
            $note = trim((string)($in['note'] ?? 'اکاؤنٹ ٹرانسفر'));
            $date = !empty($in['tx_date']) ? $in['tx_date'] : date('Y-m-d');

            if ($fromId <= 0 || $toId <= 0 || $fromId === $toId || $amount <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست اکاؤنٹس اور رقم منتخب کریں۔'], 400);
            }

            $db->beginTransaction();
            $fStmt = $db->prepare("SELECT name, balance FROM accounts WHERE id = ? FOR UPDATE");
            $fStmt->execute([$fromId]);
            $from = $fStmt->fetch();
            $tStmt = $db->prepare("SELECT name, balance FROM accounts WHERE id = ? FOR UPDATE");
            $tStmt->execute([$toId]);
            $to = $tStmt->fetch();

            if (!$from || !$to) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'اکاؤنٹ نہیں ملا۔'], 404);
            }
            if ((float)$from['balance'] < $amount) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => $from['name'] . ' میں بیلنس کم ہے۔'], 400);
            }

            $db->prepare("UPDATE accounts SET balance = balance - ? WHERE id = ?")->execute([$amount, $fromId]);
            $db->prepare("UPDATE accounts SET balance = balance + ? WHERE id = ?")->execute([$amount, $toId]);
            $db->prepare("INSERT INTO account_transactions (account_id, tx_type, amount, note, tx_date) VALUES (?, 'out', ?, ?, ?)")->execute([$fromId, $amount, 'منتقل بنام ' . $to['name'] . ($note ? ' - ' . $note : ''), $date]);
            $db->prepare("INSERT INTO account_transactions (account_id, tx_type, amount, note, tx_date) VALUES (?, 'in', ?, ?, ?)")->execute([$toId, $amount, 'وصول از ' . $from['name'] . ($note ? ' - ' . $note : ''), $date]);
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'رقم کامیابی سے منتقل ہو گئی!']);
        }

        case 'reports': {
            $from = $_GET['from'] ?? date('Y-m-01');
            $to = $_GET['to'] ?? date('Y-m-d');
            $settings = $db->query("SELECT kiln_name, owner_name, phone FROM settings WHERE id = 1")->fetch();

            $sStmt = $db->prepare("SELECT COUNT(*) AS cnt, COALESCE(SUM(quantity),0) AS qty, COALESCE(SUM(total_amount),0) AS total, COALESCE(SUM(paid_amount),0) AS paid, COALESCE(SUM(due_amount),0) AS due FROM sales WHERE sale_date BETWEEN ? AND ?");
            $sStmt->execute([$from, $to]);
            $salesSum = $sStmt->fetch();

            $sgStmt = $db->prepare("SELECT grade_label, COALESCE(SUM(quantity),0) AS qty, COALESCE(SUM(total_amount),0) AS total FROM sales WHERE sale_date BETWEEN ? AND ? GROUP BY grade_label ORDER BY total DESC");
            $sgStmt->execute([$from, $to]);
            $salesByGrade = $sgStmt->fetchAll();

            $eStmt = $db->prepare("SELECT COALESCE(SUM(amount),0) FROM expenses WHERE expense_date BETWEEN ? AND ?");
            $eStmt->execute([$from, $to]);
            $expTotal = (float)$eStmt->fetchColumn();

            $ecStmt = $db->prepare("SELECT category, COALESCE(SUM(amount),0) AS total FROM expenses WHERE expense_date BETWEEN ? AND ? GROUP BY category ORDER BY total DESC");
            $ecStmt->execute([$from, $to]);
            $expByCat = $ecStmt->fetchAll();

            $lStmt = $db->prepare("SELECT COALESCE(SUM(IF(tx_type='peshgi', amount, 0)),0) AS peshgi, COALESCE(SUM(IF(tx_type='salary_paid', amount, 0)),0) AS salary, COALESCE(SUM(IF(tx_type='work', amount, 0)),0) AS earned FROM worker_transactions WHERE tx_date BETWEEN ? AND ?");
            $lStmt->execute([$from, $to]);
            $laborSum = $lStmt->fetch();

            $receivables = $db->query("SELECT id, name, phone, balance FROM customers WHERE balance > 0 ORDER BY balance DESC")->fetchAll();
            $workersDue = $db->query("SELECT id, name, role, earned_balance, peshgi_balance, (earned_balance - peshgi_balance) AS net FROM workers ORDER BY net DESC")->fetchAll();
            $stock = $db->query("SELECT grade_label, quantity, default_rate_per_1000, ROUND((quantity / 1000) * default_rate_per_1000, 2) AS est_value FROM brick_stock ORDER BY id ASC")->fetchAll();
            $accounts = $db->query("SELECT name, type, balance FROM accounts ORDER BY id ASC")->fetchAll();

            $laborCashOut = (float)$laborSum['peshgi'] + (float)$laborSum['salary'];
            $netProfit = (float)$salesSum['total'] - ($expTotal + $laborCashOut);

            jsonResponse([
                'ok' => true,
                'settings' => $settings,
                'from' => $from,
                'to' => $to,
                'sales' => $salesSum,
                'sales_by_grade' => $salesByGrade,
                'expenses_total' => $expTotal,
                'expenses_by_category' => $expByCat,
                'labor' => $laborSum,
                'net_profit' => $netProfit,
                'receivables' => $receivables,
                'workers' => $workersDue,
                'stock' => $stock,
                'accounts' => $accounts
            ]);
        }

        case 'daily_report': {
            $dt = $_GET['date'] ?? date('Y-m-d');
            $settings = $db->query("SELECT kiln_name, owner_name, phone, opening_cash FROM settings WHERE id = 1")->fetch();

            $sStmt = $db->prepare("SELECT * FROM sales WHERE sale_date = ? ORDER BY id DESC");
            $sStmt->execute([$dt]);
            $sales = $sStmt->fetchAll();

            $pStmt = $db->prepare("SELECT cp.*, c.name AS customer_name FROM customer_payments cp JOIN customers c ON c.id = cp.customer_id WHERE cp.payment_date = ? ORDER BY cp.id DESC");
            $pStmt->execute([$dt]);
            $payments = $pStmt->fetchAll();

            $rStmt = $db->prepare("SELECT * FROM sales_returns WHERE return_date = ? ORDER BY id DESC");
            $rStmt->execute([$dt]);
            $returns = $rStmt->fetchAll();

            $prStmt = $db->prepare("SELECT p.*, w.name AS worker_name, bs.grade_label FROM production_logs p LEFT JOIN workers w ON w.id = p.worker_id LEFT JOIN brick_stock bs ON bs.grade_key = p.grade_key WHERE p.entry_date = ? ORDER BY p.id DESC");
            $prStmt->execute([$dt]);
            $production = $prStmt->fetchAll();

            $eStmt = $db->prepare("SELECT * FROM expenses WHERE expense_date = ? ORDER BY id DESC");
            $eStmt->execute([$dt]);
            $expenses = $eStmt->fetchAll();

            $wStmt = $db->prepare("SELECT wt.*, w.name AS worker_name, w.role FROM worker_transactions wt JOIN workers w ON w.id = wt.worker_id WHERE wt.tx_date = ? ORDER BY wt.id DESC");
            $wStmt->execute([$dt]);
            $workerTx = $wStmt->fetchAll();

            $salesTotal = 0; $salesCash = 0; $salesDue = 0; $salesQty = 0;
            foreach ($sales as $x) {
                $salesTotal += (float)$x['total_amount'];
                $salesCash += (float)$x['paid_amount'];
                $salesDue += (float)$x['due_amount'];
                $salesQty += (int)$x['quantity'];
            }
            $paymentsTotal = array_sum(array_map(fn($x) => (float)$x['amount'], $payments));
            $returnsTotal = array_sum(array_map(fn($x) => (float)$x['total_amount'], $returns));
            $returnsCash = array_sum(array_map(fn($x) => (float)$x['cash_refund'], $returns));
            $expensesTotal = array_sum(array_map(fn($x) => (float)$x['amount'], $expenses));
            $laborCashOut = 0;
            foreach ($workerTx as $x) {
                if ($x['tx_type'] === 'peshgi' || $x['tx_type'] === 'salary_paid') {
                    $laborCashOut += (float)$x['amount'];
                }
            }

            $cashIn = $salesCash + $paymentsTotal;
            $cashOut = $expensesTotal + $laborCashOut + $returnsCash;

            jsonResponse([
                'ok' => true,
                'date' => $dt,
                'settings' => $settings,
                'summary' => [
                    'sales_qty' => $salesQty,
                    'sales_total' => $salesTotal,
                    'sales_cash' => $salesCash,
                    'sales_due' => $salesDue,
                    'payments_total' => $paymentsTotal,
                    'returns_total' => $returnsTotal,
                    'returns_cash' => $returnsCash,
                    'expenses_total' => $expensesTotal,
                    'labor_cash_out' => $laborCashOut,
                    'cash_in' => $cashIn,
                    'cash_out' => $cashOut,
                    'net_cash' => $cashIn - $cashOut
                ],
                'sales' => $sales,
                'payments' => $payments,
                'returns' => $returns,
                'production' => $production,
                'expenses' => $expenses,
                'worker_tx' => $workerTx
            ]);
        }

        case 'delete_sale': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? $_GET['id'] ?? 0);
            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM sales WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $sale = $st->fetch();
            if (!$sale) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'فروخت کا ریکارڈ نہیں ملا۔'], 404);
            }
            $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = ?")->execute([(int)$sale['quantity'], $sale['grade_key']]);
            if ($sale['customer_id'] && (float)$sale['due_amount'] > 0) {
                $db->prepare("UPDATE customers SET balance = GREATEST(0, balance - ?) WHERE id = ?")->execute([(float)$sale['due_amount'], $sale['customer_id']]);
            }
            $db->prepare("DELETE FROM sales WHERE id = ?")->execute([$id]);
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'فروخت حذف ہو گئی اور اسٹاک واپس ہو گیا!']);
        }

        case 'edit_sale': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $gradeKey = trim((string)($in['grade_key'] ?? ''));
            $quantity = (int)($in['quantity'] ?? 0);
            $rate = (float)($in['rate_per_1000'] ?? 0);
            $transport = (float)($in['transport_fee'] ?? 0);
            $paid = (float)($in['paid_amount'] ?? 0);
            $saleType = ($in['sale_type'] ?? 'cash') === 'credit' ? 'credit' : 'cash';
            $vehicleNo = trim((string)($in['vehicle_no'] ?? ''));
            $driverName = trim((string)($in['driver_name'] ?? ''));
            $note = trim((string)($in['note'] ?? ''));
            $saleDate = !empty($in['sale_date']) ? $in['sale_date'] : date('Y-m-d');

            if ($id <= 0 || $gradeKey === '' || $quantity <= 0 || $rate <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست تفصیل درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $oldStmt = $db->prepare("SELECT * FROM sales WHERE id = ? FOR UPDATE");
            $oldStmt->execute([$id]);
            $old = $oldStmt->fetch();
            if (!$old) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'ریکارڈ نہیں ملا۔'], 404);
            }

            // Reverse old stock and customer balance
            $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = ?")->execute([(int)$old['quantity'], $old['grade_key']]);
            if ($old['customer_id'] && (float)$old['due_amount'] > 0) {
                $db->prepare("UPDATE customers SET balance = GREATEST(0, balance - ?) WHERE id = ?")->execute([(float)$old['due_amount'], $old['customer_id']]);
            }

            // Apply new stock
            $stStmt = $db->prepare("SELECT * FROM brick_stock WHERE grade_key = ? FOR UPDATE");
            $stStmt->execute([$gradeKey]);
            $stockRow = $stStmt->fetch();
            if (!$stockRow || (int)$stockRow['quantity'] < $quantity) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'اسٹاک ناکافی ہے۔'], 400);
            }

            $total = round(($quantity / 1000) * $rate + $transport, 2);
            if ($saleType === 'cash') {
                $paid = $total;
            }
            if ($paid > $total) {
                $paid = $total;
            }
            $due = max(0, round($total - $paid, 2));

            $db->prepare("UPDATE brick_stock SET quantity = quantity - ? WHERE grade_key = ?")->execute([$quantity, $gradeKey]);
            if ($old['customer_id'] && $due > 0) {
                $db->prepare("UPDATE customers SET balance = balance + ? WHERE id = ?")->execute([$due, $old['customer_id']]);
            }

            $db->prepare("UPDATE sales SET grade_key=?, grade_label=?, quantity=?, rate_per_1000=?, transport_fee=?, total_amount=?, paid_amount=?, due_amount=?, sale_type=?, vehicle_no=?, driver_name=?, note=?, sale_date=? WHERE id=?")
                ->execute([$gradeKey, $stockRow['grade_label'], $quantity, $rate, $transport, $total, $paid, $due, $saleType, $vehicleNo, $driverName, $note, $saleDate, $id]);

            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'فروخت اپڈیٹ ہو گئی!']);
        }

        case 'delete_return': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM sales_returns WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $ret = $st->fetch();
            if (!$ret) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'ریکارڈ نہیں ملا۔'], 404);
            }
            $db->prepare("UPDATE brick_stock SET quantity = GREATEST(0, quantity - ?) WHERE grade_key = ?")->execute([(int)$ret['quantity'], $ret['grade_key']]);
            $creditAdj = max(0, (float)$ret['total_amount'] - (float)$ret['cash_refund']);
            if ($ret['customer_id'] && $creditAdj > 0) {
                $db->prepare("UPDATE customers SET balance = balance + ? WHERE id = ?")->execute([$creditAdj, $ret['customer_id']]);
            }
            $db->prepare("DELETE FROM sales_returns WHERE id = ?")->execute([$id]);
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'مال واپسی کا ریکارڈ حذف ہو گیا!']);
        }

        case 'edit_customer': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $name = trim((string)($in['name'] ?? ''));
            $phone = trim((string)($in['phone'] ?? ''));
            $address = trim((string)($in['address'] ?? ''));
            if ($id <= 0 || $name === '') {
                jsonResponse(['ok' => false, 'error' => 'گاہک کا نام ضروری ہے۔'], 400);
            }
            $db->prepare("UPDATE customers SET name=?, phone=?, address=? WHERE id=?")->execute([$name, $phone, $address, $id]);
            jsonResponse(['ok' => true, 'message' => 'گاہک کی معلومات اپڈیٹ ہو گئیں!']);
        }

        case 'delete_customer': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->prepare("DELETE FROM customers WHERE id = ?")->execute([$id]);
            jsonResponse(['ok' => true, 'message' => 'گاہک حذف ہو گیا!']);
        }

        case 'delete_payment': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM customer_payments WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $p = $st->fetch();
            if ($p) {
                $db->prepare("UPDATE customers SET balance = balance + ? WHERE id = ?")->execute([(float)$p['amount'], $p['customer_id']]);
                $db->prepare("DELETE FROM customer_payments WHERE id = ?")->execute([$id]);
            }
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'وصولی حذف ہو گئی!']);
        }

        case 'edit_production': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $newQty = (int)($in['quantity'] ?? 0);
            $newGrade = trim((string)($in['grade_key'] ?? ''));
            $note = trim((string)($in['note'] ?? ''));
            $entryDate = !empty($in['entry_date']) ? $in['entry_date'] : date('Y-m-d');
            if ($id <= 0 || $newQty <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست تعداد درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM production_logs WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $old = $st->fetch();
            if (!$old) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'پیداوار کا ریکارڈ نہیں ملا۔'], 404);
            }

            $oldQty = (int)$old['quantity'];
            if ($old['type'] === 'pather') {
                $newGrade = 'kachi';
                $db->prepare("UPDATE brick_stock SET quantity = GREATEST(0, quantity - ?) WHERE grade_key = 'kachi'")->execute([$oldQty]);
                $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = 'kachi'")->execute([$newQty]);
            } else {
                if ($newGrade === '' || $newGrade === 'kachi') {
                    $newGrade = $old['grade_key'];
                }
                $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = 'kachi'")->execute([$oldQty]);
                $db->prepare("UPDATE brick_stock SET quantity = GREATEST(0, quantity - ?) WHERE grade_key = ?")->execute([$oldQty, $old['grade_key']]);

                $kachiQty = (int)$db->query("SELECT quantity FROM brick_stock WHERE grade_key = 'kachi' FOR UPDATE")->fetchColumn();
                if ($kachiQty < $newQty) {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'کچی اینٹ کا اسٹاک کم ہے (موجود: ' . number_format($kachiQty) . ')۔'], 400);
                }
                $db->prepare("UPDATE brick_stock SET quantity = quantity - ? WHERE grade_key = 'kachi'")->execute([$newQty]);
                $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = ?")->execute([$newQty, $newGrade]);
            }

            $db->prepare("UPDATE production_logs SET grade_key=?, quantity=?, note=?, entry_date=? WHERE id=?")->execute([$newGrade, $newQty, $note, $entryDate, $id]);
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'پیداوار کا ریکارڈ اپڈیٹ ہو گیا!']);
        }

        case 'edit_return': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $newQty = (int)($in['quantity'] ?? 0);
            $newRate = (float)($in['rate_per_1000'] ?? 0);
            $newCash = max(0.0, (float)($in['cash_refund'] ?? 0));
            $note = trim((string)($in['note'] ?? ''));
            $retDate = !empty($in['return_date']) ? $in['return_date'] : date('Y-m-d');

            if ($id <= 0 || $newQty <= 0 || $newRate <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست تعداد اور ریٹ درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM sales_returns WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $old = $st->fetch();
            if (!$old) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'واپسی کا ریکارڈ نہیں ملا۔'], 404);
            }

            // Reverse old return stock and credit
            $db->prepare("UPDATE brick_stock SET quantity = GREATEST(0, quantity - ?) WHERE grade_key = ?")->execute([(int)$old['quantity'], $old['grade_key']]);
            $oldCredit = max(0.0, (float)$old['total_amount'] - (float)$old['cash_refund']);
            if ($old['customer_id'] && $oldCredit > 0) {
                $db->prepare("UPDATE customers SET balance = balance + ? WHERE id = ?")->execute([$oldCredit, $old['customer_id']]);
            }

            // Apply new return
            $newTotal = round(($newQty / 1000) * $newRate, 2);
            if ($newCash > $newTotal) $newCash = $newTotal;
            $newCredit = max(0.0, round($newTotal - $newCash, 2));

            $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = ?")->execute([$newQty, $old['grade_key']]);
            if ($old['customer_id'] && $newCredit > 0) {
                $db->prepare("UPDATE customers SET balance = GREATEST(0, balance - ?) WHERE id = ?")->execute([$newCredit, $old['customer_id']]);
            }

            $db->prepare("UPDATE sales_returns SET quantity=?, rate_per_1000=?, total_amount=?, cash_refund=?, note=?, return_date=? WHERE id=?")
                ->execute([$newQty, $newRate, $newTotal, $newCash, $note, $retDate, $id]);

            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'مال واپسی اپڈیٹ ہو گئی!']);
        }

        case 'delete_production': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM production_logs WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $log = $st->fetch();
            if ($log) {
                $qty = (int)$log['quantity'];
                if ($log['type'] === 'pather') {
                    $db->prepare("UPDATE brick_stock SET quantity = GREATEST(0, quantity - ?) WHERE grade_key = 'kachi'")->execute([$qty]);
                } else {
                    $db->prepare("UPDATE brick_stock SET quantity = quantity + ? WHERE grade_key = 'kachi'")->execute([$qty]);
                    $db->prepare("UPDATE brick_stock SET quantity = GREATEST(0, quantity - ?) WHERE grade_key = ?")->execute([$qty, $log['grade_key']]);
                }
                $db->prepare("DELETE FROM production_logs WHERE id = ?")->execute([$id]);
            }
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'پیداوار کا ریکارڈ حذف ہو گیا!']);
        }

        case 'edit_worker': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $name = trim((string)($in['name'] ?? ''));
            $role = trim((string)($in['role'] ?? ''));
            $phone = trim((string)($in['phone'] ?? ''));
            $payType = ($in['pay_type'] ?? 'piece') === 'monthly' ? 'monthly' : 'piece';
            $rate = (float)($in['rate'] ?? 0);
            if ($id <= 0 || $name === '' || $rate <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست نام اور ریٹ درج کریں۔'], 400);
            }
            $db->prepare("UPDATE workers SET name=?, role=?, phone=?, pay_type=?, rate=? WHERE id=?")->execute([$name, $role, $phone, $payType, $rate, $id]);
            jsonResponse(['ok' => true, 'message' => 'مزدور کی تفصیل اپڈیٹ ہو گئی!']);
        }

        case 'delete_worker': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->prepare("DELETE FROM workers WHERE id = ?")->execute([$id]);
            jsonResponse(['ok' => true, 'message' => 'مزدور حذف ہو گیا!']);
        }

        case 'edit_worker_tx': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $newAmt = (float)($in['amount'] ?? 0);
            $note = trim((string)($in['note'] ?? ''));
            $txDate = !empty($in['tx_date']) ? $in['tx_date'] : date('Y-m-d');
            if ($id <= 0 || $newAmt <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست رقم درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM worker_transactions WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $old = $st->fetch();
            if (!$old) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'ریکارڈ نہیں ملا۔'], 404);
            }

            $diff = $newAmt - (float)$old['amount'];
            if ($old['tx_type'] === 'peshgi') {
                $db->prepare("UPDATE workers SET peshgi_balance = GREATEST(0, peshgi_balance + ?) WHERE id = ?")->execute([$diff, $old['worker_id']]);
            } elseif ($old['tx_type'] === 'work') {
                $db->prepare("UPDATE workers SET earned_balance = GREATEST(0, earned_balance + ?) WHERE id = ?")->execute([$diff, $old['worker_id']]);
            } elseif ($old['tx_type'] === 'salary_paid') {
                $db->prepare("UPDATE workers SET earned_balance = GREATEST(0, earned_balance - ?) WHERE id = ?")->execute([$diff, $old['worker_id']]);
            }

            $db->prepare("UPDATE worker_transactions SET amount=?, note=?, tx_date=? WHERE id=?")->execute([$newAmt, $note, $txDate, $id]);
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'مزدور کا اندراج اپڈیٹ ہو گیا!']);
        }

        case 'delete_worker_tx': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM worker_transactions WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $tx = $st->fetch();
            if ($tx) {
                $amt = (float)$tx['amount'];
                if ($tx['tx_type'] === 'peshgi') {
                    $db->prepare("UPDATE workers SET peshgi_balance = GREATEST(0, peshgi_balance - ?) WHERE id = ?")->execute([$amt, $tx['worker_id']]);
                } elseif ($tx['tx_type'] === 'work') {
                    $db->prepare("UPDATE workers SET earned_balance = GREATEST(0, earned_balance - ?) WHERE id = ?")->execute([$amt, $tx['worker_id']]);
                } elseif ($tx['tx_type'] === 'salary_paid') {
                    $db->prepare("UPDATE workers SET earned_balance = earned_balance + ? WHERE id = ?")->execute([$amt, $tx['worker_id']]);
                }
                $db->prepare("DELETE FROM worker_transactions WHERE id = ?")->execute([$id]);
            }
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'مزدور کا اندراج حذف ہو گیا!']);
        }

        case 'edit_expense': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $category = trim((string)($in['category'] ?? ''));
            $title = trim((string)($in['title'] ?? ''));
            $amount = (float)($in['amount'] ?? 0);
            $date = !empty($in['expense_date']) ? $in['expense_date'] : date('Y-m-d');
            if ($id <= 0 || $title === '' || $amount <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست تفصیل اور رقم درج کریں۔'], 400);
            }
            $db->prepare("UPDATE expenses SET category=?, title=?, amount=?, expense_date=? WHERE id=?")->execute([$category, $title, $amount, $date, $id]);
            jsonResponse(['ok' => true, 'message' => 'خرچہ اپڈیٹ ہو گیا!']);
        }

        case 'delete_expense': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->prepare("DELETE FROM expenses WHERE id = ?")->execute([$id]);
            jsonResponse(['ok' => true, 'message' => 'خرچہ حذف ہو گیا!']);
        }

        case 'edit_account': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $name = trim((string)($in['name'] ?? ''));
            $type = in_array($in['type'] ?? '', ['cash', 'bank', 'mobile'], true) ? $in['type'] : 'bank';
            $hasOpening = array_key_exists('opening_balance', $in) && $in['opening_balance'] !== '' && $in['opening_balance'] !== null;
            if ($id <= 0 || $name === '') {
                jsonResponse(['ok' => false, 'error' => 'اکاؤنٹ کا نام ضروری ہے۔'], 400);
            }
            $db->beginTransaction();
            $oldStmt = $db->prepare("SELECT opening_balance FROM accounts WHERE id = ? FOR UPDATE");
            $oldStmt->execute([$id]);
            $oldOpening = (float)$oldStmt->fetchColumn();
            if ($hasOpening) {
                $newOpening = (float)$in['opening_balance'];
                $diff = $newOpening - $oldOpening;
                $db->prepare("UPDATE accounts SET name=?, type=?, opening_balance=?, balance = balance + ? WHERE id=?")->execute([$name, $type, $newOpening, $diff, $id]);
            } else {
                $db->prepare("UPDATE accounts SET name=?, type=? WHERE id=?")->execute([$name, $type, $id]);
            }
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'اکاؤنٹ اپڈیٹ ہو گیا!']);
        }

        case 'delete_account': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->prepare("DELETE FROM accounts WHERE id = ?")->execute([$id]);
            jsonResponse(['ok' => true, 'message' => 'اکاؤنٹ حذف ہو گیا!']);
        }

        case 'edit_account_tx': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $newAmt = (float)($in['amount'] ?? 0);
            $note = trim((string)($in['note'] ?? ''));
            $txDate = !empty($in['tx_date']) ? $in['tx_date'] : date('Y-m-d');
            if ($id <= 0 || $newAmt <= 0) {
                jsonResponse(['ok' => false, 'error' => 'درست رقم درج کریں۔'], 400);
            }

            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM account_transactions WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $old = $st->fetch();
            if (!$old) {
                $db->rollBack();
                jsonResponse(['ok' => false, 'error' => 'اکاؤنٹ اندراج نہیں ملا۔'], 404);
            }

            $oldSigned = $old['tx_type'] === 'in' ? (float)$old['amount'] : -(float)$old['amount'];
            $newSigned = $old['tx_type'] === 'in' ? $newAmt : -$newAmt;
            $delta = $newSigned - $oldSigned;

            $db->prepare("UPDATE accounts SET balance = balance + ? WHERE id = ?")->execute([$delta, $old['account_id']]);
            $db->prepare("UPDATE account_transactions SET amount=?, note=?, tx_date=? WHERE id=?")->execute([$newAmt, $note, $txDate, $id]);
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'اکاؤنٹ اندراج اپڈیٹ ہو گیا!']);
        }

        case 'delete_account_tx': {
            $in = getJsonInput();
            $id = (int)($in['id'] ?? 0);
            $db->beginTransaction();
            $st = $db->prepare("SELECT * FROM account_transactions WHERE id = ? FOR UPDATE");
            $st->execute([$id]);
            $tx = $st->fetch();
            if ($tx) {
                $delta = $tx['tx_type'] === 'in' ? -(float)$tx['amount'] : (float)$tx['amount'];
                $db->prepare("UPDATE accounts SET balance = balance + ? WHERE id = ?")->execute([$delta, $tx['account_id']]);
                $db->prepare("DELETE FROM account_transactions WHERE id = ?")->execute([$id]);
            }
            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'اکاؤنٹ اندراج حذف ہو گیا!']);
        }

        case 'adjust_balance': {
            $in = getJsonInput();
            $entityType = $in['entity_type'] ?? '';
            $entityId = (int)($in['entity_id'] ?? 0);
            $newBalance = (float)($in['new_balance'] ?? 0);
            $field = ($in['field_name'] ?? 'balance') === 'peshgi_balance' ? 'peshgi_balance' : (($in['field_name'] ?? '') === 'earned_balance' ? 'earned_balance' : 'balance');
            $note = trim((string)($in['note'] ?? 'بیلنس ایڈجسٹمنٹ'));
            $adjDate = !empty($in['adj_date']) ? $in['adj_date'] : date('Y-m-d');

            if ($entityId <= 0 || !in_array($entityType, ['account', 'customer', 'worker'], true) || $newBalance < 0) {
                jsonResponse(['ok' => false, 'error' => 'درست تفصیل اور بیلنس درج کریں۔'], 400);
            }

            $db->beginTransaction();
            if ($entityType === 'account') {
                $st = $db->prepare("SELECT balance FROM accounts WHERE id = ? FOR UPDATE");
                $st->execute([$entityId]);
                $old = $st->fetchColumn();
                if ($old === false) {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'اکاؤنٹ نہیں ملا۔'], 404);
                }
                $old = (float)$old;
                $diff = round($newBalance - $old, 2);
                if ($diff != 0.0) {
                    $db->prepare("UPDATE accounts SET balance = ? WHERE id = ?")->execute([$newBalance, $entityId]);
                    $txType = $diff > 0 ? 'in' : 'out';
                    $db->prepare("INSERT INTO account_transactions (account_id, tx_type, amount, note, tx_date) VALUES (?, ?, ?, ?, ?)")
                        ->execute([$entityId, $txType, abs($diff), 'بیلنس ایڈجسٹمنٹ: ' . ($note ?: 'دستی درستگی'), $adjDate]);
                }
                $field = 'balance';
            } elseif ($entityType === 'customer') {
                $st = $db->prepare("SELECT balance FROM customers WHERE id = ? FOR UPDATE");
                $st->execute([$entityId]);
                $old = $st->fetchColumn();
                if ($old === false) {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'گاہک نہیں ملا۔'], 404);
                }
                $old = (float)$old;
                $diff = round($newBalance - $old, 2);
                $db->prepare("UPDATE customers SET balance = ? WHERE id = ?")->execute([$newBalance, $entityId]);
                $field = 'balance';
            } else {
                if (!in_array($field, ['earned_balance', 'peshgi_balance'], true)) {
                    $field = 'earned_balance';
                }
                $st = $db->prepare("SELECT $field FROM workers WHERE id = ? FOR UPDATE");
                $st->execute([$entityId]);
                $old = $st->fetchColumn();
                if ($old === false) {
                    $db->rollBack();
                    jsonResponse(['ok' => false, 'error' => 'مزدور نہیں ملا۔'], 404);
                }
                $old = (float)$old;
                $diff = round($newBalance - $old, 2);
                $db->prepare("UPDATE workers SET $field = ? WHERE id = ?")->execute([$newBalance, $entityId]);
                if ($diff != 0.0) {
                    $txNote = 'بیلنس ایڈجسٹمنٹ (' . ($field === 'peshgi_balance' ? 'پیشگی' : 'کمائی') . '): ' . ($note ?: 'دستی درستگی');
                    $txType = $field === 'peshgi_balance' ? 'peshgi' : 'work';
                    if ($diff > 0) {
                        $db->prepare("INSERT INTO worker_transactions (worker_id, tx_type, quantity, amount, note, tx_date) VALUES (?, ?, 0, ?, ?, ?)")
                            ->execute([$entityId, $txType, $diff, $txNote, $adjDate]);
                    }
                }
            }

            $db->prepare("INSERT INTO balance_adjustments (entity_type, entity_id, field_name, old_balance, new_balance, diff, note, adj_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
                ->execute([$entityType, $entityId, $field, $old, $newBalance, $diff, $note, $adjDate]);

            $db->commit();
            jsonResponse(['ok' => true, 'message' => 'بیلنس کامیابی سے ایڈجسٹ ہو گیا!']);
        }

        case 'update_settings': {
            $in = getJsonInput();
            $kilnName = trim((string)($in['kiln_name'] ?? ''));
            $ownerName = trim((string)($in['owner_name'] ?? ''));
            $phone = trim((string)($in['phone'] ?? ''));
            $openingCash = (float)($in['opening_cash'] ?? 0);
            $newPin = trim((string)($in['pin_code'] ?? ''));
            if ($kilnName === '') {
                jsonResponse(['ok' => false, 'error' => 'بھٹے کا نام ضروری ہے۔'], 400);
            }
            if ($newPin !== '') {
                if (!preg_match('/^\d{4,6}$/', $newPin)) {
                    jsonResponse(['ok' => false, 'error' => 'پن کوڈ 4 سے 6 ہندسوں کا ہونا چاہیے۔'], 400);
                }
                $db->prepare("UPDATE settings SET kiln_name = ?, owner_name = ?, phone = ?, opening_cash = ?, pin_code = ? WHERE id = 1")->execute([$kilnName, $ownerName, $phone, $openingCash, $newPin]);
            } else {
                $db->prepare("UPDATE settings SET kiln_name = ?, owner_name = ?, phone = ?, opening_cash = ? WHERE id = 1")->execute([$kilnName, $ownerName, $phone, $openingCash]);
            }
            jsonResponse(['ok' => true, 'message' => 'سیٹنگز محفوظ ہو گئیں!']);
        }

        default:
            jsonResponse(['ok' => false, 'error' => 'Invalid action'], 404);
    }
} catch (Throwable $e) {
    if (isset($db) && $db->inTransaction()) {
        $db->rollBack();
    }
    jsonResponse(['ok' => false, 'error' => 'سرور کی خرابی: ' . $e->getMessage()], 500);
}
