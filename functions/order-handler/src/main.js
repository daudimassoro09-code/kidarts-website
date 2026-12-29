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
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json"
};

const jsonResponse = (res, data, status = 200) =>
  res.json(data, status, corsHeaders);

export default async ({ req, res, log }) => {
  if (req.method === "OPTIONS") {
    return res.text("", 200, corsHeaders);
  }

  if (req.method !== "POST") {
    return jsonResponse(res,
      { success: false, message: "Only POST requests are allowed." },
      405
    );
  }

  try {
    const body = req.bodyJson ?? JSON.parse(req.bodyText || "{}");

    const customerName = String(body.name || "").trim();
    const customerPhone = String(body.phone || "").trim();
    const orderType = String(body.service || "").trim();
    const paymentMethod = String(body.payment || "").trim();

    if (!customerName || !customerPhone || !orderType || !paymentMethod) {
      return jsonResponse(res,
        { success: false, message: "Please complete all required fields." },
        400
      );
    }

    if (customerName.length > 120 || customerPhone.length > 40) {
      return jsonResponse(res,
        { success: false, message: "Some fields are too long." },
        400
      );
    }

    if (!allowedServices.includes(orderType)) {
      return jsonResponse(res,
        { success: false, message: "Please choose a valid service." },
        400
      );
    }

    if (!allowedPayments.includes(paymentMethod)) {
      return jsonResponse(res,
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

    return jsonResponse(res, {
      success: true,
      message: "Your artwork request has been received."
    });
  } catch (error) {
    log("KIDARTS order error: " + (error?.message || "Unknown error"));
    log("KIDARTS error details: " + (error?.stack || "No stack available"));
    log("KIDARTS network cause: " + (error?.cause?.code || error?.cause?.message || "No cause details"));
    log("KIDARTS cause details: " + JSON.stringify({
      name: error?.cause?.name || null,
      code: error?.cause?.code || null,
      message: error?.cause?.message || null,
      stack: error?.cause?.stack || null
    }));
    log("KIDARTS endpoint check: " + String(process.env.APPWRITE_FUNCTION_API_ENDPOINT || "MISSING"));
    log("KIDARTS project check: " + String(process.env.APPWRITE_FUNCTION_PROJECT_ID || "MISSING"));
    log("KIDARTS request key length: " + String(req.headers["x-appwrite-key"] || "").length);
    log("KIDARTS config check: " + JSON.stringify({
      endpointPresent: Boolean(process.env.APPWRITE_FUNCTION_API_ENDPOINT),
      projectPresent: Boolean(process.env.APPWRITE_FUNCTION_PROJECT_ID),
      databasePresent: Boolean(process.env.APPWRITE_DATABASE_ID),
      tablePresent: Boolean(process.env.APPWRITE_TABLE_ID),
      requestKeyPresent: Boolean(req.headers["x-appwrite-key"])
    }));
    return jsonResponse(res,
      {
        success: false,
        message: "We could not save your request. Please try again later."
      },
      500
    );
  }
};
