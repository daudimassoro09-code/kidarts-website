import { Client, TablesDB, ID } from "node-appwrite";

const allowedServices = [
  "Custom pencil portrait",
  "Existing artwork",
  "Photography",
  "Graphic design"
];

const allowedPayments = [
  "M-Pesa",
  "Airtel Money",
  "HaloPesa",
  "Mixx by Yas"
];

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://kidarts-website.vercel.app",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

export default async ({ req, res, log }) => {
  const json = (data, status = 200) => res.json(data, status, corsHeaders);

  if (req.method === "OPTIONS") {
    return res.text("", 204, corsHeaders);
  }

  if (req.method !== "POST") {
    return json(
      { success: false, message: "Only POST requests are allowed." },
      405
    );
  }

  try {
    const body = req.bodyJson ?? JSON.parse(req.bodyRaw || "{}");

    const customerName = String(body.name || "").trim();
    const customerPhone = String(body.phone || "").trim();
    const orderType = String(body.service || "").trim();
    const paymentMethod = String(body.payment || "").trim();

    if (!customerName || !customerPhone || !orderType || !paymentMethod) {
      return json(
        { success: false, message: "Please complete all required fields." },
        400
      );
    }

    if (customerName.length > 120 || customerPhone.length > 40) {
      return json(
        { success: false, message: "Some fields are too long." },
        400
      );
    }

    if (!allowedServices.includes(orderType)) {
      return json(
        { success: false, message: "Please choose a valid service." },
        400
      );
    }

    if (!allowedPayments.includes(paymentMethod)) {
      return json(
        { success: false, message: "Please choose a valid payment method." },
        400
      );
    }

    const framing = String(body.frame || "No") === "Yes";
    const lamination = String(body.lamination || "No") === "Yes";

    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(req.headers["x-appwrite-key"]);

    const tablesDB = new TablesDB(client);

    await tablesDB.createRow({
      databaseId: process.env.APPWRITE_DATABASE_ID,
      tableId: process.env.APPWRITE_TABLE_ID,
      rowId: ID.unique(),
      data: {
        customerName,
        customerPhone,
        orderType,
        framing,
        lamination,
        amount: 0,
        paymentMethod,
        paymentStatus: "pending",
        orderStatus: "new"
      }
    });

    log("KIDARTS order saved successfully.");

    return json({
      success: true,
      message: "Your artwork request has been received."
    });
  } catch (error) {
    log("KIDARTS order error: " + (error?.message || "Unknown error"));
    return json(
      {
        success: false,
        message: "We could not save your request. Please try again later."
      },
      500
    );
  }
};
