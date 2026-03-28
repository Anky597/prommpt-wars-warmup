import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Mic, 
  MicOff, 
  Camera, 
  Send, 
  AlertTriangle, 
  ShieldCheck, 
  MapPin, 
  Navigation,
  Loader2,
  X,
  History,
  Info,
  List,
  Map as MapIcon,
  Search,
  Filter,
  Clock,
  ChevronRight
} from 'lucide-react';
import { cn } from './lib/utils';
import { parseMultimodalChaos, type HazardReport } from './services/gemini';
import { geocodeLocation, getAvoidanceRadius, type Coords } from './services/maps';

declare const google: any;

// --- Components ---

const StatusBadge = ({ severity }: { severity: string }) => {
  const colors = {
    LOW: 'bg-blue-50 text-blue-600 border-blue-200',
    MEDIUM: 'bg-amber-50 text-amber-600 border-amber-200',
    HIGH: 'bg-orange-50 text-orange-600 border-orange-200',
    CRITICAL: 'bg-red-50 text-red-600 border-red-200 animate-pulse',
  };
  return (
    <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider", colors[severity as keyof typeof colors])}>
      {severity}
    </span>
  );
};

const ActivityFeed = ({ logs }: { logs: string[] }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [logs]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-2">
          <div className="w-1 h-1 bg-emerald-500 rounded-full animate-pulse" />
          System Activity
        </h4>
        <span className="text-[9px] font-mono text-slate-300">Live Feed</span>
      </div>
      <div ref={scrollRef} className="bg-white border border-slate-200 rounded-xl p-3 h-28 overflow-y-auto font-sans text-[11px] text-slate-600 shadow-sm space-y-2">
        {logs.map((log, i) => (
          <motion.div 
            initial={{ opacity: 0, x: -5 }}
            animate={{ opacity: 1, x: 0 }}
            key={i} 
            className="flex gap-3 items-start border-l-2 border-slate-100 pl-2"
          >
            <span className="text-[9px] font-mono text-slate-300 shrink-0 mt-0.5">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            <span className="leading-relaxed">{log}</span>
          </motion.div>
        ))}
        {logs.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center opacity-30 gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
            <span className="text-[10px] italic">Monitoring Bangalore Sector...</span>
          </div>
        )}
      </div>
    </div>
  );
};

const IncidentCard = ({ incident, onClick }: { incident: HazardReport, onClick: () => void }) => (
  <motion.div 
    layout
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    onClick={onClick}
    className="group bg-white border border-slate-200 hover:border-emerald-500/50 hover:shadow-md rounded-2xl p-5 cursor-pointer transition-all active:scale-[0.99]"
  >
    <div className="flex justify-between items-start mb-3">
      <div className="flex items-center gap-3">
        <div className={cn(
          "p-2 rounded-xl shadow-sm",
          incident.severity_level === 'CRITICAL' ? "bg-red-50 text-red-500" : "bg-emerald-50 text-emerald-500"
        )}>
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-800 tracking-tight">{incident.hazard_type}</h3>
          <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
            <Clock className="w-3 h-3" />
            {new Date(incident.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
      </div>
      <StatusBadge severity={incident.severity_level} />
    </div>
    <p className="text-xs text-slate-600 line-clamp-2 mb-4 leading-relaxed">{incident.summary}</p>
    <div className="flex items-center justify-between pt-3 border-t border-slate-50">
      <div className="flex items-center gap-2 text-[11px] text-slate-400">
        <MapPin className="w-3.5 h-3.5 text-emerald-500" />
        <span className="truncate max-w-[180px]">{incident.address}</span>
      </div>
      <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 opacity-0 group-hover:opacity-100 transition-opacity">
        View Details
        <ChevronRight className="w-3.5 h-3.5" />
      </div>
    </div>
  </motion.div>
);

// --- Main App ---

const BANGALORE_COORDS = { lat: 12.9716, lng: 77.5946 };

export default function App() {
  const [activeTab, setActiveTab] = useState<'map' | 'directory'>('map');
  const [input, setInput] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [incidents, setIncidents] = useState<HazardReport[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<HazardReport | null>(null);
  const [userLocation, setUserLocation] = useState<Coords>(BANGALORE_COORDS);
  const [image, setImage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  const mapRef = useRef<HTMLDivElement>(null);
  const googleMap = useRef<any>(null);
  const markers = useRef<Map<string, any>>(new Map());
  const circles = useRef<Map<string, any>>(new Map());

  // Initialize Map
  useEffect(() => {
    if (mapRef.current && !googleMap.current) {
      googleMap.current = new google.maps.Map(mapRef.current, {
        center: BANGALORE_COORDS,
        zoom: 12,
        styles: [
          {
            "featureType": "all",
            "elementType": "labels.text.fill",
            "stylers": [{ "color": "#616161" }]
          },
          {
            "featureType": "all",
            "elementType": "labels.text.stroke",
            "stylers": [{ "color": "#f5f5f5" }]
          },
          {
            "featureType": "landscape",
            "elementType": "all",
            "stylers": [{ "color": "#f5f5f5" }]
          },
          {
            "featureType": "poi",
            "elementType": "all",
            "stylers": [{ "visibility": "off" }]
          },
          {
            "featureType": "road",
            "elementType": "all",
            "stylers": [{ "saturation": -100 }, { "lightness": 45 }]
          },
          {
            "featureType": "water",
            "elementType": "all",
            "stylers": [{ "color": "#e9e9e9" }, { "visibility": "on" }]
          }
        ],
        disableDefaultUI: true,
      });
    }
  }, []);

  // Update Markers when incidents change
  useEffect(() => {
    if (!googleMap.current) return;

    // Clear removed markers
    const currentIds = new Set(incidents.map(i => i.id));
    markers.current.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.setMap(null);
        markers.current.delete(id);
        circles.current.get(id)?.setMap(null);
        circles.current.delete(id);
      }
    });

    // Add new markers
    incidents.forEach(incident => {
      if (!markers.current.has(incident.id)) {
        const marker = new google.maps.Marker({
          position: incident.coords,
          map: googleMap.current,
          title: incident.hazard_type,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: incident.severity_level === 'CRITICAL' ? '#ef4444' : '#f59e0b',
            fillOpacity: 0.9,
            strokeWeight: 2,
            strokeColor: '#ffffff'
          }
        });
        
        marker.addListener('click', () => {
          setSelectedIncident(incident);
          setActiveTab('map');
          googleMap.current?.panTo(incident.coords);
          googleMap.current?.setZoom(16);
        });

        const circle = new google.maps.Circle({
          strokeColor: incident.severity_level === 'CRITICAL' ? "#ef4444" : "#f59e0b",
          strokeOpacity: 0.5,
          strokeWeight: 1,
          fillColor: incident.severity_level === 'CRITICAL' ? "#ef4444" : "#f59e0b",
          fillOpacity: 0.15,
          map: googleMap.current,
          center: incident.coords,
          radius: getAvoidanceRadius(incident.severity_level),
        });

        markers.current.set(incident.id, marker);
        circles.current.set(incident.id, circle);
      }
    });
  }, [incidents]);

  const addLog = (msg: string) => setLogs(prev => [...prev, msg]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setImage(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const processReport = async () => {
    if (!input && !image) return;
    
    setIsProcessing(true);
    setSelectedIncident(null);
    addLog("Initializing Aegis Core Protocol...");
    
    try {
      addLog("Analyzing multimodal tactical data...");
      const result = await parseMultimodalChaos(input, image || undefined);
      addLog(`Hazard identified: ${result.hazard_type} (${result.severity_level})`);

      addLog("Resolving precise geospatial coordinates...");
      let coords: Coords;
      let address: string;

      if (result.is_relative_location) {
        addLog("Relative location detected. Using reporter's GPS...");
        coords = userLocation;
        address = "Reporter's Current Location";
      } else {
        addLog(`Geocoding location: ${result.colloquial_location}...`);
        try {
          const geo = await geocodeLocation(result.colloquial_location, userLocation);
          coords = geo.coords;
          address = geo.address;
          addLog("Location verified via Geocoding API.");
        } catch (err: any) {
          if (err.message === "GEO_ZERO_RESULTS" && googleMap.current) {
            addLog("Geocoding failed. Attempting Places API tactical search...");
            const service = new google.maps.places.PlacesService(googleMap.current);
            const placesResult = await new Promise<{ coords: Coords; address: string } | null>((resolve) => {
              service.textSearch({ query: result.colloquial_location, location: userLocation, radius: 5000 }, (results, status) => {
                if (status === google.maps.places.PlacesServiceStatus.OK && results?.[0]) {
                  resolve({
                    coords: { lat: results[0].geometry?.location?.lat() || 0, lng: results[0].geometry?.location?.lng() || 0 },
                    address: results[0].formatted_address || results[0].name || "Unknown Place"
                  });
                } else resolve(null);
              });
            });
            if (placesResult) {
              coords = placesResult.coords;
              address = placesResult.address;
              addLog("Location resolved via local landmark proximity.");
            } else {
              addLog("Warning: Specific location not found. Defaulting to reporter's coordinates.");
              coords = userLocation;
              address = "Approximate Location";
            }
          } else throw err;
        }
      }

      const newIncident: HazardReport = {
        ...result,
        id: Math.random().toString(36).substr(2, 9),
        timestamp: Date.now(),
        coords,
        address,
        image: image || undefined
      };

      setIncidents(prev => [newIncident, ...prev]);
      setSelectedIncident(newIncident);
      addLog("Incident successfully logged to Aegis Directory.");
      
      if (googleMap.current) {
        googleMap.current.panTo(coords);
        googleMap.current.setZoom(16);
      }

      setInput('');
      setImage(null);
      setActiveTab('map');

    } catch (err: any) {
      addLog(`Critical Error: ${err.message || 'Unknown failure'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredIncidents = useMemo(() => {
    return incidents.filter(i => 
      i.hazard_type.toLowerCase().includes(searchQuery.toLowerCase()) ||
      i.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      i.address.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [incidents, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-emerald-100">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-slate-200 px-6 py-4 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-emerald-600 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-200">
            <ShieldCheck className="text-white w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold tracking-tight uppercase text-slate-800">Aegis Bangalore</h1>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Tactical Response</p>
          </div>
        </div>
        
        <div className="flex bg-slate-100 p-1 rounded-2xl border border-slate-200">
          <button 
            onClick={() => setActiveTab('map')}
            className={cn(
              "flex items-center gap-2 px-5 py-2 rounded-xl text-[11px] font-bold transition-all",
              activeTab === 'map' ? "bg-white text-emerald-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
            )}
          >
            <MapIcon className="w-3.5 h-3.5" />
            Tactical Map
          </button>
          <button 
            onClick={() => setActiveTab('directory')}
            className={cn(
              "flex items-center gap-2 px-5 py-2 rounded-xl text-[11px] font-bold transition-all",
              activeTab === 'directory' ? "bg-white text-emerald-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
            )}
          >
            <List className="w-3.5 h-3.5" />
            Incident Directory
          </button>
        </div>
      </header>

      <main className="pt-28 pb-32 px-6 max-w-2xl mx-auto">
        <AnimatePresence mode="wait">
          {activeTab === 'map' ? (
            <motion.div 
              key="map-view"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="space-y-8"
            >
              {/* Map Section */}
              <div className="relative h-[400px] rounded-[2.5rem] overflow-hidden border border-slate-200 shadow-2xl shadow-slate-200/50 group">
                <div ref={mapRef} className="w-full h-full grayscale-[0.2] contrast-[1.1]" />
                <div className="absolute top-6 left-6 z-10 flex flex-col gap-2">
                  <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-2xl px-4 py-2.5 flex items-center gap-2.5 shadow-xl">
                    <Navigation className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-[11px] font-bold text-slate-700">Bangalore Sector Active</span>
                  </div>
                </div>
                
                <AnimatePresence>
                  {selectedIncident && (
                    <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 20 }}
                      className="absolute bottom-6 left-6 right-6 z-10"
                    >
                      <div className="bg-white/95 backdrop-blur-xl border border-slate-200 rounded-[2rem] p-6 shadow-2xl">
                        <div className="flex justify-between items-start mb-3">
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-orange-50 rounded-xl">
                              <AlertTriangle className="w-5 h-5 text-orange-500" />
                            </div>
                            <h3 className="text-sm font-extrabold uppercase tracking-tight text-slate-800">{selectedIncident.hazard_type}</h3>
                          </div>
                          <div className="flex items-center gap-3">
                            <StatusBadge severity={selectedIncident.severity_level} />
                            <button onClick={() => setSelectedIncident(null)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                              <X className="w-4 h-4 text-slate-400" />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 mb-4 leading-relaxed font-medium">{selectedIncident.summary}</p>
                        <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                          <div className="flex flex-wrap gap-2">
                            {selectedIncident.extracted_entities.slice(0, 3).map((e, i) => (
                              <span key={i} className="text-[9px] px-2.5 py-1 bg-slate-50 border border-slate-100 rounded-lg text-slate-500 font-bold">
                                {e}
                              </span>
                            ))}
                          </div>
                          <span className="text-[10px] text-slate-400 font-bold">{selectedIncident.address}</span>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Activity Feed */}
              <ActivityFeed logs={logs} />

              {/* Input Area */}
              <div className="space-y-5">
                <div className="relative group">
                  <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Describe the situation... (e.g. 'Fallen tree on MG Road near Brigade Road intersection')"
                    className="w-full bg-white border border-slate-200 rounded-[2rem] p-6 text-sm focus:outline-none focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500/50 transition-all min-h-[140px] shadow-sm group-hover:shadow-md placeholder:text-slate-300"
                  />
                  <div className="absolute bottom-6 right-6 flex items-center gap-3">
                    <label className="p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl cursor-pointer transition-all active:scale-95 relative border border-slate-100">
                      <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                      <Camera className={cn("w-5 h-5", image ? "text-emerald-600" : "text-slate-400")} />
                      {image && <div className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-500 rounded-full border-2 border-white" />}
                    </label>
                    <button 
                      onClick={() => setIsRecording(!isRecording)}
                      className={cn(
                        "p-3 rounded-2xl transition-all active:scale-95 border",
                        isRecording 
                          ? "bg-red-50 border-red-100 text-red-500 animate-pulse" 
                          : "bg-slate-50 border-slate-100 text-slate-400 hover:bg-slate-100"
                      )}
                    >
                      {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                <button
                  onClick={processReport}
                  disabled={isProcessing || (!input && !image)}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold py-5 rounded-[2rem] transition-all flex items-center justify-center gap-3 shadow-xl shadow-emerald-200 active:scale-[0.98]"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-6 h-6 animate-spin" />
                      <span className="tracking-tight">Analyzing Tactical Data...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-5 h-5" />
                      <span className="tracking-tight">Deploy Incident Report</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div 
              key="directory-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-8"
            >
              {/* Search & Filter */}
              <div className="flex gap-4">
                <div className="relative flex-1">
                  <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                  <input 
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search incidents, locations, or types..."
                    className="w-full bg-white border border-slate-200 rounded-2xl py-4 pl-14 pr-6 text-sm focus:outline-none focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500/50 transition-all shadow-sm"
                  />
                </div>
                <button className="p-4 bg-white border border-slate-200 rounded-2xl hover:bg-slate-50 transition-all shadow-sm active:scale-95">
                  <Filter className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              {/* Incident List */}
              <div className="space-y-5">
                {filteredIncidents.length > 0 ? (
                  filteredIncidents.map((incident) => (
                    <IncidentCard 
                      key={incident.id} 
                      incident={incident} 
                      onClick={() => {
                        setSelectedIncident(incident);
                        setActiveTab('map');
                        googleMap.current?.panTo(incident.coords);
                        googleMap.current?.setZoom(16);
                      }}
                    />
                  ))
                ) : (
                  <div className="text-center py-24 bg-white border-2 border-dashed border-slate-200 rounded-[2.5rem]">
                    <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6">
                      <Search className="w-8 h-8 text-slate-200" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-800 mb-1">No tactical records found</h3>
                    <p className="text-xs text-slate-400">Try adjusting your search or filters.</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer Info */}
      <footer className="fixed bottom-0 left-0 right-0 p-8 bg-gradient-to-t from-slate-50 to-transparent pointer-events-none">
        <div className="max-w-2xl mx-auto flex justify-between items-center opacity-40">
          <div className="flex items-center gap-2.5">
            <Info className="w-3.5 h-3.5 text-slate-900" />
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-900">Aegis Protocol Active</span>
          </div>
          <span className="text-[10px] font-mono font-bold text-slate-900">LAT: {userLocation?.lat.toFixed(4)} LNG: {userLocation?.lng.toFixed(4)}</span>
        </div>
      </footer>

      {/* Image Preview Overlay */}
      <AnimatePresence>
        {image && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="fixed top-24 right-6 z-[60] w-32 h-32 rounded-xl overflow-hidden border-2 border-emerald-500 shadow-2xl group"
          >
            <img src={image} className="w-full h-full object-cover" />
            <button 
              onClick={() => setImage(null)}
              className="absolute top-1 right-1 p-1 bg-black/60 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <X className="w-3 h-3" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
