import app from "./app.js";
import { connectToDatabase } from "./config/database.js";
import { environment } from "./config/environment.js";

if (!environment.isVercel) {
    connectToDatabase()
        .then(() => {
            app.listen(environment.port, () => console.log(`Vynaro admin panel: http://localhost:${environment.port}`));
        })
        .catch((error) => {
            console.error("MongoDB connection failed:", error.message);
            process.exitCode = 1;
        });
}
