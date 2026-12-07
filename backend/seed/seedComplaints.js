import Complaint from "../models/complaintModel.js"

const hoursAgo = (h) => new Date(Date.now() - h * 60 * 60 * 1000)
const hoursFrom = (date, h) => new Date(date.getTime() + h * 60 * 60 * 1000)

export async function seedComplaints(wardsByCode, citizens, authorities) {
    const fallbackCitizen = citizens[0]
    const fallbackAuth = authorities[0]

    const specs = [
        { key: "01", ward: "W01", cit: 0, cat: "Water Leakage", pri: "Normal", status: "Pending", ago: 4, loc: "Miyapur Main Rd, Near Metro Pillar 612", desc: "Continuous pipeline joint leakage causing water pooling near bus bay." },
        { key: "02", ward: "W01", cit: 1, cat: "Low Water Pressure", pri: "Normal", status: "Acknowledged", ago: 10, loc: "Madinaguda Crossroad, Lane 3", desc: "Upper-floor apartments receiving very weak morning water pressure." },
        { key: "03", ward: "W01", cit: 0, cat: "Irregular Water Supply", pri: "Normal", status: "In Progress", ago: 18, loc: "Allwyn Colony Phase 2", desc: "Supply schedule shifted unpredictably by 3 hours for the last four days." },
        { key: "04", ward: "W01", cit: 1, cat: "No Water Supply", pri: "High", status: "Resolved", ago: 42, resAgo: 30, loc: "JP Nagar Colony, Miyapur", desc: "Complete supply outage after valve maintenance.", note: "Main distribution valve reopened and pressure restored." },

        { key: "05", ward: "W02", cit: 2, cat: "Contaminated Water", pri: "Critical", status: "Pending", ago: 3, sensor: true, loc: "KPHB Phase 3, Road No. 4", desc: "Foul odor and muddy discoloration in tap water since early morning." },
        { key: "06", ward: "W02", cit: 3, cat: "Contaminated Water", pri: "Critical", status: "In Progress", ago: 8, sensor: true, loc: "Kukatpally Housing Board, Block B", desc: "High turbidity and metallic taste reported by 12 households.", note: "Field team collecting water samples and flushing distribution line." },
        { key: "07", ward: "W02", cit: 2, cat: "Water Leakage", pri: "Normal", status: "Acknowledged", ago: 14, loc: "Vivekananda Nagar Park Road", desc: "Underground pipe seepage noticed near footpath." },
        { key: "08", ward: "W02", cit: 3, cat: "Low Water Pressure", pri: "Normal", status: "Resolved", ago: 50, resAgo: 36, loc: "Moosapet Y-Junction, Kukatpally", desc: "Pressure dropped significantly during morning cycle.", note: "Silt cleared from inline strainer; normal flow verified." },

        { key: "09", ward: "W03", cit: 4, cat: "No Water Supply", pri: "High", status: "Pending", ago: 5, sensor: true, loc: "Chandanagar Railway Station Rd", desc: "Zero water supply in residential block since 6 AM." },
        { key: "10", ward: "W03", cit: 5, cat: "No Water Supply", pri: "High", status: "In Progress", ago: 15, sensor: true, loc: "Gangaram Lake View Enclave", desc: "No municipal water supply for two consecutive cycles.", note: "Pump station feeder repair underway." },
        { key: "11", ward: "W03", cit: 4, cat: "Irregular Water Supply", pri: "Normal", status: "Resolved", ago: 60, resAgo: 40, loc: "Tara Nagar, Chandanagar", desc: "Supply lasting less than 20 minutes per cycle.", note: "Booster timing adjusted to full 60-minute cycle." },
        { key: "12", ward: "W03", cit: 5, cat: "Water Leakage", pri: "Normal", status: "Rejected", ago: 72, loc: "BHEL Township Outer Gate", desc: "Water overflow from private overhead tank.", note: "Inspected on site; issue originates from private tank float valve, not municipal line." },

        { key: "13", ward: "W04", cit: 6, cat: "Contaminated Water", pri: "Critical", status: "Acknowledged", ago: 9, loc: "Nizampet Village Rd, Hanuman Temple", desc: "Yellowish water observed after recent storm drain work.", note: "Chlorination check and line isolation scheduled." },
        { key: "14", ward: "W04", cit: 7, cat: "Low Water Pressure", pri: "Normal", status: "Pending", ago: 30, loc: "Pragathi Nagar Lakefront", desc: "Minimal flow reaching sump during morning supply." },
        { key: "15", ward: "W04", cit: 6, cat: "Water Leakage", pri: "Normal", status: "In Progress", ago: 20, loc: "Bachupally Cross, Nizampet", desc: "Broken service tee spraying water onto road.", note: "Replacement clamp dispatched with maintenance crew." },
        { key: "16", ward: "W04", cit: 7, cat: "Irregular Water Supply", pri: "Normal", status: "Resolved", ago: 80, resAgo: 58, loc: "Vasanth Nagar, Nizampet", desc: "Alternate-day supply missed twice this week.", note: "Zone valve schedule synchronized." },

        { key: "17", ward: "W05", cit: 8, cat: "No Water Supply", pri: "High", status: "Pending", ago: 6, loc: "Hafeezpet Flyover Service Rd", desc: "No water supply in Aditya Nagar lane since yesterday." },
        { key: "18", ward: "W05", cit: 9, cat: "Water Leakage", pri: "Normal", status: "Pending", ago: 12, loc: "Kondapur-Hafeezpet Border Rd", desc: "Continuous clean water leakage from manhole chamber." },
        { key: "19", ward: "W05", cit: 8, cat: "Low Water Pressure", pri: "Normal", status: "Acknowledged", ago: 22, loc: "Prem Nagar, Hafeezpet", desc: "Low pressure across 8 houses in street 5." },
        { key: "20", ward: "W05", cit: 9, cat: "Contaminated Water", pri: "Critical", status: "Resolved", ago: 96, resAgo: 76, loc: "Vinayaka Nagar, Hafeezpet", desc: "Suspected sewage mixing near damaged lateral line.", note: "Damaged lateral replaced and post-repair TDS confirmed normal." }
    ]

    let created = 0
    let reused = 0

    for (const s of specs) {
        const demoKey = `demo-complaint-${s.key}`
        const existing = await Complaint.findOne({ demoKey })
        if (existing) {
            reused += 1
            continue
        }

        const ward = wardsByCode[s.ward]
        const citizen = citizens[s.cit] || fallbackCitizen
        const createdAt = hoursAgo(s.ago)
        const slaHours = s.pri === "Critical" ? 6 : s.pri === "High" ? 12 : (ward?.slaHours || 24)
        const slaDueAt = hoursFrom(createdAt, slaHours)
        const resolvedAt = s.status === "Resolved" ? hoursAgo(s.resAgo || 2) : null

        const history = [
            { status: "Pending", note: "Demo complaint submitted", updatedBy: citizen?._id || null, updatedAt: createdAt }
        ]
        if (s.status !== "Pending") {
            history.push({
                status: s.status,
                note: s.note || `Status updated to ${s.status}`,
                updatedBy: ward?.assignedAuthority || fallbackAuth?._id || null,
                updatedAt: resolvedAt || hoursAgo(Math.max(1, s.ago - 2))
            })
        }

        await Complaint.create({
            createdBy: citizen?._id || null,
            ward: ward?._id || null,
            category: s.cat,
            description: s.desc,
            location: s.loc,
            priority: s.pri,
            status: s.status,
            resolutionNotes: s.note || "",
            sensorVerified: Boolean(s.sensor),
            slaDueAt,
            resolvedAt,
            statusHistory: history,
            isDemo: true,
            demoKey,
            createdAt,
            updatedAt: resolvedAt || createdAt
        })
        created += 1
    }

    console.log(`[Seed:Complaints] created=${created}, existing=${reused}`)
}
