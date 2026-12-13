import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

export async function GET() {
    try {
        // Report the tracked release APK that Admin > Settings links to. Only use
        // a local build artifact when no published APK is present.
        const candidatePaths = [
            path.join(process.cwd(), "public/downloads/student-app.apk"),
            path.join(process.cwd(), "mobile/build/app/outputs/flutter-apk/app-release.apk")
        ];
        const filePath = candidatePaths.find((candidate) => fs.existsSync(candidate)) ?? null;
        const fileStats = filePath ? fs.statSync(filePath) : null;
        const fileSize = fileStats?.size ?? 0;
        const mtimeMs = fileStats?.mtimeMs ? Math.floor(fileStats.mtimeMs) : 0;

        // Dynamically resolve version from mobile/pubspec.yaml if present
        let version = "0.1.0+14";
        let versionCode = 14;
        try {
            const pubspecPath = path.join(process.cwd(), "mobile/pubspec.yaml");
            if (fs.existsSync(pubspecPath)) {
                const content = fs.readFileSync(pubspecPath, "utf8");
                const match = content.match(/^version:\s*([^\s]+)/m);
                if (match) {
                    version = match[1];
                    const codeMatch = version.match(/\+(\d+)$/);
                    if (codeMatch) {
                        versionCode = parseInt(codeMatch[1], 10);
                    }
                }
            }
        } catch (_) {}

        const sizeMb = fileSize > 0 ? (fileSize / (1024 * 1024)).toFixed(1) : "73.5";

        return NextResponse.json({
            version,
            versionCode,
            minVersionCode: 1,
            lastModified: mtimeMs,
            fileSize: fileSize,
            fileSizeFormatted: `${sizeMb} MB`,
            downloadUrl: "/api/v1/app/download",
            releaseNotes: "Parents can sign in with mobile number plus child letter; matching schools are selected by name when needed. Students can view published offline exam results.",
            forceUpdate: false,
        });
    } catch (error) {
        console.error("App version check error:", error);
        return NextResponse.json({ error: "Failed to fetch version info" }, { status: 500 });
    }
}
