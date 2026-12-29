export default async ({ req, res, log }) => {
  log("KIDARTS Order Handler started.");

  if (req.method !== "POST") {
    return res.json(
      {
        success: false,
        message: "Only POST requests are allowed."
      },
      405
    );
  }

  return res.json({
    success: true,
    message: "KIDARTS Order Handler is working!"
  });
};
