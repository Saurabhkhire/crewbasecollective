import "dotenv/config";
import { buildDerivedData } from "../server/src/data/repository.js";

void buildDerivedData().then(() => console.log("Built client/public/data and copied images."));
