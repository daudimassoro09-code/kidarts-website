import { Client, TablesDB, ID, Account } from "node-appwrite";

const allowedServices = [
  "Custom pencil portrait",
  "Existing artwork",
  "Photography",
  "Graphic design"
];

const allowedPayments = ["M-Pesa", "Airtel Money", "HaloPesa", "Mixx by Yas"];

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://kidarts-website.vercel.app",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Appwrite-User-JWT",
  "Content-Type": "application/json"
};

const jsonResponse = (res, data, status = 200) => res.json(data, status, corsHeaders);

function databaseClient(req) {
  return new Client()
    .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
    .setKey(req.headers["x-appwrite-key"]);
}

async function requireAdmin(req, log) {
  const headers = req.headers || {};
  const jwtHeader = Object.keys(headers).find(
    key => key.toLowerCase() === "x-appwrite-user-jwt"
  );
  const jwt = jwtHeader ? headers[jwtHeader] : null;

  // Log only whether required values exist. Never log the JWT itself.
  log("Admin auth check: JWT present=" + Boolean(jwt));
  log("Admin auth check: ADMIN_USER_ID configured=" + Boolean(process.env.ADMIN_USER_ID));

  if (!jwt || !process.env.ADMIN_USER_ID) return false;

  const userClient = new Client()
    .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
    .setJWT(jwt);

  const account = new Account(userClient);
  const user = await account.get();
  log("Admin auth check: authenticated user matched=" + (user.$id === process.env.ADMIN_USER_ID));
  return user.$id === process.env.ADMIN_USER_ID;
}

export default async ({ req, res, log }) => {
  if (req.method === "OPTIONS") return res.text("", 200, corsHeaders);

  try {
    const tablesDB = new TablesDB(databaseClient(req));

    if (req.method === "POST") {
      const body = req.bodyJson ?? JSON.parse(req.bodyText || "{}");
      const customerName = String(body.name || "").trim();
      const customerPhone = String(body.phone || "").trim();
      const orderType = String(body.service || "").trim();
      const paymentMethod = String(body.payment || "").trim();

      if (!customerName || !customerPhone || !orderType || !paymentMethod) {
        return jsonResponse(res, { success: false, message: "Please complete all required fields." }, 400);
      }
      if (customerName.length > 120 || customerPhone.length > 40) {
        return jsonResponse(res, { success: false, message: "Some fields are too long." }, 400);
      }
      if (!allowedServices.includes(orderType) || !allowedPayments.includes(paymentMethod)) {
        return jsonResponse(res, { success: false, message: "Please choose a valid service and payment method." }, 400);
      }

      await tablesDB.createRow({
        databaseId: process.env.APPWRITE_DATABASE_ID,
        tableId: process.env.APPWRITE_TABLE_ID,
        rowId: ID.unique(),
        data: {
          customerName,
          customerPhone,
          orderType,
          framing: String(body.frame || "No") === "Yes",
          lamination: String(body.lamination || "No") === "Yes",
          amount: 0,
          paymentMethod,
          paymentStatus: "pending",
          orderStatus: "new"
        }
      });

      log("KIDARTS order saved successfully.");
      return jsonResponse(res, { success: true, message: "Your artwork request has been received." });
    }

    if (req.method === "GET" || req.method === "PATCH") {
      if (!(await requireAdmin(req, log))) {
        return jsonResponse(res, { success: false, message: "Admin access required." }, 401);
      }

      if (req.method === "GET") {
        const result = await tablesDB.listRows({
          databaseId: process.env.APPWRITE_DATABASE_ID,
          tableId: process.env.APPWRITE_TABLE_ID,
          queries: []
        });
        return jsonResponse(res, { success: true, rows: result.rows || [] });
      }

      const body = req.bodyJson ?? JSON.parse(req.bodyText || "{}");
      const rowId = String(body.rowId || "").trim();
      const paymentStatus = String(body.paymentStatus || "").trim();
      const orderStatus = String(body.orderStatus || "").trim();

      if (!rowId) return jsonResponse(res, { success: false, message: "Missing order ID." }, 400);
      const allowedPaymentStatuses = ["pending", "paid"];
      const allowedOrderStatuses = ["new", "in progress", "completed", "cancelled"];
      if (!allowedPaymentStatuses.includes(paymentStatus) || !allowedOrderStatuses.includes(orderStatus)) {
        return jsonResponse(res, { success: false, message: "Invalid order status." }, 400);
      }

      const updateData = { paymentStatus, orderStatus };
      if (body.amount !== undefined) {
        const amount = Number(body.amount);
        if (!Number.isSafeInteger(amount) || amount < 0 || amount > 100000000) {
          return jsonResponse(res, { success: false, message: "Enter a valid price in TZS." }, 400);
        }
        updateData.amount = amount;
      }

      const updated = await tablesDB.updateRow({
        databaseId: process.env.APPWRITE_DATABASE_ID,
        tableId: process.env.APPWRITE_TABLE_ID,
        rowId,
        data: updateData
      });
      return jsonResponse(res, { success: true, row: updated, message: "Order updated." });
    }

    return jsonResponse(res, { success: false, message: "Method not allowed." }, 405);
  } catch (error) {
    log("KIDARTS order error: " + (error?.message || "Unknown error"));
    log("KIDARTS error details: " + (error?.stack || "No stack available"));
    return jsonResponse(res, { success: false, message: "We could not complete that request. Please try again." }, 500);
  }
};
