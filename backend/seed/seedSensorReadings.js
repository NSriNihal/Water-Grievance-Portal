import SensorReading from "../models/sensorReadingModel.js"
import Complaint from "../models/complaintModel.js"

const minsAgo = (m) => new Date(Date.now() - m * 60 * 1000)

export async function seedSensorReadings(wardsByCode) {
    const specs = [
        // W01 Miyapur (Normal)
        { key: "W01-1", ward: "W01", flow: 17.8, tds: 252, status: "NORMAL", alerts: [], mins: 90 },
        { key: "W01-2", ward: "W01", flow: 18.1, tds: 248, status: "NORMAL", alerts: [], mins: 45 },
        { key: "W01-3", ward: "W01", flow: 18.4, tds: 245, status: "NORMAL", alerts: [], mins: 10 },

        // W02 Kukatpally (High TDS > 500 ppm alert)
        { key: "W02-1", ward: "W02", flow: 15.0, tds: 410, status: "NORMAL", alerts: [], mins: 120 },
        { key: "W02-2", ward: "W02", flow: 14.5, tds: 590, status: "ALERT", alerts: ["Contaminated Water"], mins: 40 },
        { key: "W02-3", ward: "W02", flow: 14.2, tds: 685, status: "ALERT", alerts: ["Contaminated Water"], mins: 8 },

        // W03 Chandanagar (Zero flow alert)
        { key: "W03-1", ward: "W03", flow: 12.6, tds: 305, status: "NORMAL", alerts: [], mins: 110 },
        { key: "W03-2", ward: "W03", flow: 0, tds: 312, status: "ALERT", alerts: ["No Water Supply"], mins: 50 },
        { key: "W03-3", ward: "W03", flow: 0, tds: 310, status: "ALERT", alerts: ["No Water Supply"], mins: 15 },

        // W04 Nizampet (Stale connectivity: last reading 180 mins ago)
        { key: "W04-1", ward: "W04", flow: 12.1, tds: 405, status: "NORMAL", alerts: [], mins: 260 },
        { key: "W04-2", ward: "W04", flow: 11.8, tds: 415, status: "NORMAL", alerts: [], mins: 220 },
        { key: "W04-3", ward: "W04", flow: 11.5, tds: 420, status: "NORMAL", alerts: [], mins: 180 },

        // W05 Hafeezpet (Normal)
        { key: "W05-1", ward: "W05", flow: 15.4, tds: 282, status: "NORMAL", alerts: [], mins: 100 },
        { key: "W05-2", ward: "W05", flow: 15.8, tds: 278, status: "NORMAL", alerts: [], mins: 55 },
        { key: "W05-3", ward: "W05", flow: 16.0, tds: 275, status: "NORMAL", alerts: [], mins: 20 }
    ]

    let created = 0
    let reused = 0

    for (const s of specs) {
        const demoKey = `demo-reading-${s.key}`
        const existing = await SensorReading.findOne({ demoKey })
        if (existing) {
            reused += 1
            continue
        }

        const ward = wardsByCode[s.ward]
        if (!ward) continue

        let linkedComplaints = []
        if (s.alerts.length) {
            const matched = await Complaint.find({
                ward: ward._id,
                category: { $in: s.alerts },
                status: { $in: ["Pending", "Acknowledged", "In Progress"] }
            }).select("_id")
            linkedComplaints = matched.map(c => c._id)
        }

        await SensorReading.create({
            ward: ward._id,
            flowLpm: s.flow,
            tdsPpm: s.tds,
            deviceStatus: s.status,
            alerts: s.alerts,
            complaints: linkedComplaints,
            source: "simulated",
            isSimulated: true,
            sensorId: `SIM-ESP32-${s.ward}`,
            isDemo: true,
            demoKey,
            observedAt: minsAgo(s.mins)
        })
        created += 1
    }

    console.log(`[Seed:SensorReadings] created=${created}, existing=${reused}`)
}
