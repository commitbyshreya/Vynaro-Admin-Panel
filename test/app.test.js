import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import mongoose from "mongoose";

process.env.ADMIN_USERNAME = "qa-admin";
process.env.ADMIN_PASSWORD = "qa-admin-password";
process.env.AGENT_KEY_ENCRYPTION_SECRET = "qa-encryption-secret-that-is-at-least-32-characters";
process.env.AGENT_KEYS_JSON = JSON.stringify([
    { id: "qa-agent", name: "QA Agent", key: "qa-agent-login-key" },
]);
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/vynaro-qa";

const originalConnect = mongoose.connect;
mongoose.connect = async () => mongoose;

const [{ default: app }, { default: Property }, { default: Agent }, { default: Amenity }, { default: Lead }] = await Promise.all([
    import("../app.js"),
    import("../models/Property.js"),
    import("../models/Agent.js"),
    import("../models/Amenity.js"),
    import("../models/Lead.js"),
]);

function query(result) {
    return {
        select() { return this; },
        sort() { return this; },
        lean: async () => result,
        then(resolve, reject) {
            return Promise.resolve(result).then(resolve, reject);
        },
    };
}

const managedAgents = [];

function makeManagedAgent(data) {
    const agent = {
        ...data,
        set(updates) {
            Object.assign(this, updates);
        },
        async save() {},
        toObject() {
            return {
                id: this.id,
                name: this.name,
                username: this.username,
                keyHash: this.keyHash,
                keyEncrypted: this.keyEncrypted,
            };
        },
    };
    managedAgents.push(agent);
    return agent;
}

const properties = [
    {
        _id: "agent-property",
        category: "buy",
        name: "Agent listing",
        location: "Pune",
        price: "50 Lac",
        type: "For Sale",
        meta: "2 BHK",
        images: [],
        published: true,
        createdBy: "qa-agent",
        createdByName: "QA Agent",
    },
    {
        _id: "admin-property",
        category: "commercial",
        name: "Admin listing",
        location: "Mumbai",
        price: "2 Cr",
        type: "For Sale",
        meta: "Office",
        images: [],
        published: true,
        createdBy: "admin",
    },
];

const originalModelMethods = {
    propertyFind: Property.find,
    propertyFindOne: Property.findOne,
    propertyFindById: Property.findById,
    propertyCreate: Property.create,
    agentFind: Agent.find,
    agentFindOne: Agent.findOne,
    agentExists: Agent.exists,
    agentCreate: Agent.create,
    agentFindOneAndDelete: Agent.findOneAndDelete,
    agentUpdateMany: Agent.updateMany,
    amenityFind: Amenity.find,
    amenityCreate: Amenity.create,
    leadFind: Lead.find,
};

Property.find = (filter = {}) => query(properties.filter((property) =>
    (filter.createdBy === undefined || property.createdBy === filter.createdBy)
    && (filter.published === undefined || property.published === filter.published)));
Property.findOne = async (filter = {}) => properties.find((property) =>
    property._id === filter._id
    && (filter.createdBy === undefined || property.createdBy === filter.createdBy)) || null;
Property.findById = () => ({
    select() { return this; },
    then(resolve, reject) {
        return Promise.resolve({
            images: [{ data: Buffer.from("test image bytes"), contentType: "image/jpeg" }],
        }).then(resolve, reject);
    },
});
Property.create = async (data) => ({
    toObject: () => ({ ...data, _id: "created-property" }),
});
Agent.find = () => query(managedAgents.map((agent) => agent.toObject()));
Agent.findOne = (filter = {}) => {
    const agent = managedAgents.find((candidate) => {
        if (filter.id) return candidate.id === filter.id;
        if (filter.$or) {
            const usernameMatches = filter.$or.some((condition) => {
                if (condition.username) return candidate.username === condition.username;
                return condition.id?.$regex && new RegExp(condition.id.$regex, condition.id.$options).test(candidate.id);
            });
            return usernameMatches && candidate.keyHash === filter.keyHash;
        }
        return false;
    });
    return query(agent || null);
};
Agent.exists = async ({ id }) => managedAgents.some((agent) => agent.id === id);
Agent.create = async (data) => makeManagedAgent(data);
Agent.updateMany = async () => ({ modifiedCount: 0 });
Agent.findOneAndDelete = async ({ id }) => {
    const index = managedAgents.findIndex((agent) => agent.id === id);
    if (index < 0) return null;
    return managedAgents.splice(index, 1)[0];
};
Amenity.find = () => query([{ _id: "qa-amenity", name: "Covered parking" }]);
Amenity.create = async ({ name }) => ({ _id: "created-amenity", name });
Lead.find = () => query([]);

let server;
let origin;

before(async () => {
    server = app.listen(0);
    await once(server, "listening");
    origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    mongoose.connect = originalConnect;
    Property.find = originalModelMethods.propertyFind;
    Property.findOne = originalModelMethods.propertyFindOne;
    Property.findById = originalModelMethods.propertyFindById;
    Property.create = originalModelMethods.propertyCreate;
    Agent.find = originalModelMethods.agentFind;
    Agent.findOne = originalModelMethods.agentFindOne;
    Agent.exists = originalModelMethods.agentExists;
    Agent.create = originalModelMethods.agentCreate;
    Agent.findOneAndDelete = originalModelMethods.agentFindOneAndDelete;
    Agent.updateMany = originalModelMethods.agentUpdateMany;
    managedAgents.length = 0;
    Amenity.find = originalModelMethods.amenityFind;
    Amenity.create = originalModelMethods.amenityCreate;
    Lead.find = originalModelMethods.leadFind;
});

async function request(path, { username, password, ...options } = {}) {
    const headers = new Headers(options.headers);
    if (username) headers.set("x-username", username);
    if (password) headers.set("x-password", password);
    const response = await fetch(`${origin}${path}`, { ...options, headers });
    return { response, body: await response.json() };
}

test("unknown API routes return a JSON 404 instead of the SPA document", async () => {
    const { response, body } = await request("/api/not-a-route");
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("content-type").split(";")[0], "application/json");
    assert.deepEqual(body, { error: "API route not found." });
});

test("session authentication uses username and password without an account-type selector", async () => {
    const invalid = await request("/api/session", { username: "qa-admin", password: "incorrect-password" });
    assert.equal(invalid.response.status, 401);
    assert.match(invalid.body.error, /forgot your password.*contact the admin/i);

    const admin = await request("/api/session", { username: "qa-admin", password: "qa-admin-password" });
    assert.equal(admin.response.status, 200);
    assert.deepEqual(admin.body, { role: "admin", name: "Admin", username: "qa-admin" });

    const projectManager = await request("/api/session", { username: "qa-agent", password: "qa-agent-login-key" });
    assert.equal(projectManager.response.status, 200);
    assert.deepEqual(projectManager.body, { role: "agent", name: "QA Agent", username: "qa-agent" });
});

test("admin can create, edit, and delete a Project Manager", async () => {
    const adminCredentials = { username: "qa-admin", password: "qa-admin-password" };
    const shortPassword = await request("/api/agents", {
        ...adminCredentials,
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            id: "too-short",
            name: "Too Short",
            username: "too-short",
            password: "abc12",
        }),
    });
    assert.equal(shortPassword.response.status, 400);
    assert.match(shortPassword.body.error, /at least 6 characters/i);

    const { response, body } = await request("/api/agents", {
        ...adminCredentials,
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            id: "new-manager",
            name: "New Manager",
            username: "new-manager",
            password: "abc123",
        }),
    });
    assert.equal(response.status, 201);
    assert.equal(body.username, "new-manager");
    assert.equal(body.password, "abc123");

    const listed = await request("/api/agents", adminCredentials);
    assert.equal(listed.body[0].password, "abc123");

    const edited = await request("/api/agents/new-manager", {
        ...adminCredentials,
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            name: "Updated Manager",
            username: "new-manager",
            password: "def456",
        }),
    });
    assert.equal(edited.response.status, 200);
    assert.equal(edited.body.password, "def456");
    assert.equal((await request("/api/session", {
        username: "new-manager",
        password: "abc123",
    })).response.status, 401);
    assert.equal((await request("/api/session", {
        username: "new-manager",
        password: "def456",
    })).response.status, 200);

    assert.equal((await request("/api/session", {
        username: "new-manager",
        password: "def456",
    })).response.status, 200);

    const deleted = await request("/api/agents/new-manager", {
        ...adminCredentials,
        method: "DELETE",
    });
    assert.equal(deleted.response.status, 200);
    assert.deepEqual(deleted.body, { ok: true });
    const remaining = await request("/api/agents", adminCredentials);
    assert.equal(remaining.response.status, 200);
    assert.equal(remaining.body.some((agent) => agent.id === "new-manager"), false);

    const legacyDelete = await request("/api/agents/qa-agent", {
        ...adminCredentials,
        method: "DELETE",
    });
    assert.equal(legacyDelete.response.status, 409);
});

test("agents can list only their properties and cannot access admin-only lead APIs", async () => {
    const agentCredentials = { username: "qa-agent", password: "qa-agent-login-key" };
    const adminCredentials = { username: "qa-admin", password: "qa-admin-password" };
    const agentProperties = await request("/api/properties", agentCredentials);
    assert.equal(agentProperties.response.status, 200);
    assert.deepEqual(agentProperties.body.map((property) => property.name), ["Agent listing"]);
    assert.equal("postedBy" in agentProperties.body[0], false);

    const adminProperties = await request("/api/properties", adminCredentials);
    assert.equal(adminProperties.response.status, 200);
    assert.deepEqual(adminProperties.body.map((property) => property.name), ["Agent listing", "Admin listing"]);
    assert.equal(adminProperties.body[0].postedBy, "QA Agent");
    assert.equal(adminProperties.body[0].category, "property");
    assert.equal(adminProperties.body[0].type, "Ready to Move In");
    assert.equal(adminProperties.body[1].type, "Ready to Move In");
    const publicProperties = await request("/api/properties/public");
    assert.deepEqual(
        [...new Set(publicProperties.body.map((property) => property.type))].sort(),
        ["Ready to Move In"],
    );
    assert.equal((await request("/api/leads", agentCredentials)).response.status, 403);
    assert.equal((await request("/api/properties/admin-property", {
        ...agentCredentials,
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Attempted takeover" }),
    })).response.status, 404);
    assert.equal((await request("/api/properties/admin-property", {
        ...agentCredentials,
        method: "DELETE",
    })).response.status, 403);
});

test("agents may view and create amenities but cannot update them", async () => {
    const credentials = { username: "qa-agent", password: "qa-agent-login-key" };
    const listing = await request("/api/amenities", credentials);
    assert.equal(listing.response.status, 200);
    assert.equal(listing.body[0].name, "Covered parking");

    const created = await request("/api/amenities", {
        ...credentials,
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Balcony" }),
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.name, "Balcony");

    const update = await request("/api/amenities/qa-amenity", {
        ...credentials,
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Changed amenity" }),
    });
    assert.equal(update.response.status, 403);
});

test("agents can create properties with a supported raster image", async () => {
    for (const category of ["property", "commercial", "luxury"]) {
        const invalidListingType = new FormData();
        invalidListingType.append("category", category);
        invalidListingType.append("type", "For Sale");
        const invalid = await request("/api/properties", {
            username: "qa-agent",
            password: "qa-agent-login-key",
            method: "POST",
            body: invalidListingType,
        });
        assert.equal(invalid.response.status, 400);
        assert.match(invalid.body.error, /Under Construction or Ready to Move In/i);
    }

    const form = new FormData();
    for (const [name, value] of Object.entries({
        category: "property",
        name: "Created listing",
        location: "Pune",
        price: "50",
        priceUnit: "lakhs",
        type: "Ready to Move In",
        bhk: "2 BHK",
        area: "1080",
        furnishing: "Furnished",
        parking: "1",
        floor: "2",
    })) form.append(name, value);
    form.append("images", new Blob(["test image bytes"], { type: "image/jpeg" }), "property.jpg");
    const { response, body } = await request("/api/properties", {
        username: "qa-agent",
        password: "qa-agent-login-key",
        method: "POST",
        body: form,
    });
    assert.equal(response.status, 201);
    assert.equal(body.name, "Created listing");
    assert.equal(body.type, "Ready to Move In");
    assert.deepEqual(body.images, ["/api/images/created-property/0"]);
    assert.equal("createdBy" in body, false);
});

test("served property images disable MIME sniffing", async () => {
    const response = await fetch(`${origin}/api/images/qa-property/0`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type").split(";")[0], "image/jpeg");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("non-raster upload types return a clear 400 error", async () => {
    for (const [mimeType, filename] of [["text/plain", "notes.txt"], ["image/svg+xml", "vector.svg"]]) {
        const form = new FormData();
        form.append("images", new Blob(["not a raster image"], { type: mimeType }), filename);
        const { response, body } = await request("/api/properties", {
            username: "qa-admin",
            password: "qa-admin-password",
            method: "POST",
            body: form,
        });
        assert.equal(response.status, 400);
        assert.deepEqual(body, { error: "Only JPEG, PNG, GIF, WebP, or AVIF images are allowed." });
    }
});
