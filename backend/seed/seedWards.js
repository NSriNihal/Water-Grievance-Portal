import Ward from "../models/wardModel.js"

const DEMO_WARDS = [
    {
        demoKey: "demo-ward-W01",
        wardId: "W01",
        name: "Miyapur",
        slaHours: 24,
        coordinates: { latitude: 17.4969, longitude: 78.3548 }
    },
    {
        demoKey: "demo-ward-W02",
        wardId: "W02",
        name: "Kukatpally",
        slaHours: 18,
        coordinates: { latitude: 17.4948, longitude: 78.3996 }
    },
    {
        demoKey: "demo-ward-W03",
        wardId: "W03",
        name: "Chandanagar",
        slaHours: 24,
        coordinates: { latitude: 17.4936, longitude: 78.3274 }
    },
    {
        demoKey: "demo-ward-W04",
        wardId: "W04",
        name: "Nizampet",
        slaHours: 24,
        coordinates: { latitude: 17.5166, longitude: 78.3822 }
    },
    {
        demoKey: "demo-ward-W05",
        wardId: "W05",
        name: "Hafeezpet",
        slaHours: 24,
        coordinates: { latitude: 17.4841, longitude: 78.3567 }
    }
]

export async function seedWards() {
    const wardsByCode = {}
    let created = 0
    let reused = 0

    for (const item of DEMO_WARDS) {
        let ward = await Ward.findOne({ wardId: item.wardId })
        if (!ward) {
            ward = await Ward.create({
                wardId: item.wardId,
                name: item.name,
                slaHours: item.slaHours,
                coordinates: item.coordinates,
                isActive: true,
                isDemo: true,
                demoKey: item.demoKey
            })
            created += 1
        } else {
            if (!ward.coordinates?.latitude && item.coordinates) {
                ward.coordinates = item.coordinates
                await ward.save()
            }
            reused += 1
        }
        wardsByCode[item.wardId] = ward
    }

    console.log(`[Seed:Wards] created=${created}, existing=${reused}`)
    return wardsByCode
}
