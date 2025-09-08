import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  PermissionsAndroid,
  Platform,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { BleManager, Device } from 'react-native-ble-plx';

const App = () => {
  const [bleManager] = useState(new BleManager());
  const [isScanning, setIsScanning] = useState(false);
  const [devices, setDevices] = useState([]);
  const [connectedDevice, setConnectedDevice] = useState(null);
  const [bluetoothState, setBluetoothState] = useState('Unknown');
  const [services, setServices] = useState([]);
  const [characteristics, setCharacteristics] = useState([]);
  const [dataToSend, setDataToSend] = useState('Hello BLE!');
  const [receivedData, setReceivedData] = useState([]);

  useEffect(() => {
    bleManager.state().then((state) => {
      setBluetoothState(state);
    });

    const subscription = bleManager.onStateChange((state) => {
      setBluetoothState(state);
    }, true);

    return () => {
      subscription.remove();
      bleManager.destroy();
    };
  }, [bleManager]);

  // Request permissions for Android
  const requestPermissions = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
        ]);

        const allPermissionsGranted = Object.values(granted).every(
          permission => permission === PermissionsAndroid.RESULTS.GRANTED
        );

        if (!allPermissionsGranted) {
          Alert.alert('Permissions Required', 'BLE requires location permissions to work');
          return false;
        }
      } catch (err) {
        console.warn(err);
        return false;
      }
    }
    return true;
  };

  // Start scanning for BLE devices
  const startScan = async () => {
    const hasPermissions = await requestPermissions();
    if (!hasPermissions) return;

    if (bluetoothState !== 'PoweredOn') {
      Alert.alert('Bluetooth', 'Please enable Bluetooth to scan for devices');
      return;
    }

    setIsScanning(true);
    setDevices([]);

    bleManager.startDeviceScan(null, null, (error, device) => {
      if (error) {
        console.log('Scan error:', error);
        setIsScanning(false);
        return;
      }

      if (device && device.name) {
        setDevices(prevDevices => {
          // Avoid duplicates
          const existingDevice = prevDevices.find(d => d.id === device.id);
          if (existingDevice) {
            return prevDevices;
          }
          return [...prevDevices, device];
        });
      }
    });

    // Stop scanning after 10 seconds
    setTimeout(() => {
      stopScan();
    }, 10000);
  };

  const stopScan = () => {
    bleManager.stopDeviceScan();
    setIsScanning(false);
  };

  // Connect to a BLE device
  const connectToDevice = async (device) => {
    try {
      setIsScanning(false);
      bleManager.stopDeviceScan();

      const connectedDevice = await device.connect();
      setConnectedDevice(connectedDevice);

      // Discover services and characteristics
      const deviceWithServices = await connectedDevice.discoverAllServicesAndCharacteristics();
      const services = await deviceWithServices.services();
      
      setServices(services);
      
      // Get characteristics for all services
      const allCharacteristics = [];
      for (const service of services) {
        const chars = await service.characteristics();
        allCharacteristics.push(...chars);
      }
      setCharacteristics(allCharacteristics);

      Alert.alert('Success', `Connected to ${device.name || 'Unknown Device'}`);
    } catch (error) {
      console.log('Connection error:', error);
      Alert.alert('Error', 'Failed to connect to device');
    }
  };

  // Disconnect from device
  const disconnectDevice = async () => {
    if (connectedDevice) {
      try {
        await connectedDevice.cancelConnection();
        setConnectedDevice(null);
        setServices([]);
        setCharacteristics([]);
        Alert.alert('Disconnected', 'Device disconnected successfully');
      } catch (error) {
        console.log('Disconnect error:', error);
      }
    }
  };

  // Read data from characteristic
  const readCharacteristic = async (characteristic) => {
    try {
      const result = await characteristic.read();
      const data = Buffer.from(result.value, 'base64').toString('utf-8');
      setReceivedData(prev => [...prev, {
        id: Date.now(),
        type: 'read',
        data: data,
        timestamp: new Date().toLocaleTimeString()
      }]);
      Alert.alert('Data Read', `Received: ${data}`);
    } catch (error) {
      console.log('Read error:', error);
      Alert.alert('Error', 'Failed to read from characteristic');
    }
  };

  // Write data to characteristic
  const writeCharacteristic = async (characteristic) => {
    try {
      const data = Buffer.from(dataToSend).toString('base64');
      await characteristic.writeWithResponse(data);
      setReceivedData(prev => [...prev, {
        id: Date.now(),
        type: 'write',
        data: dataToSend,
        timestamp: new Date().toLocaleTimeString()
      }]);
      Alert.alert('Data Sent', `Sent: ${dataToSend}`);
    } catch (error) {
      console.log('Write error:', error);
      Alert.alert('Error', 'Failed to write to characteristic');
    }
  };

  // Subscribe to notifications
  const subscribeToNotifications = async (characteristic) => {
    try {
      characteristic.monitor((error, char) => {
        if (error) {
          console.log('Monitor error:', error);
          return;
        }
        const data = Buffer.from(char.value, 'base64').toString('utf-8');
        setReceivedData(prev => [...prev, {
          id: Date.now(),
          type: 'notification',
          data: data,
          timestamp: new Date().toLocaleTimeString()
        }]);
      });
      Alert.alert('Subscribed', 'Listening for notifications');
    } catch (error) {
      console.log('Subscribe error:', error);
      Alert.alert('Error', 'Failed to subscribe to notifications');
    }
  };

  const renderDevice = (device) => (
    <TouchableOpacity
      key={device.id}
      style={styles.deviceItem}
      onPress={() => connectToDevice(device)}
    >
      <View>
        <Text style={styles.deviceName}>{device.name || 'Unknown Device'}</Text>
        <Text style={styles.deviceId}>ID: {device.id}</Text>
        <Text style={styles.rssi}>RSSI: {device.rssi || 'N/A'}</Text>
      </View>
    </TouchableOpacity>
  );

  const renderCharacteristic = (characteristic) => (
    <View key={characteristic.uuid} style={styles.characteristicItem}>
      <Text style={styles.charUuid}>UUID: {characteristic.uuid}</Text>
      <Text style={styles.charProperties}>
        Properties: {characteristic.isReadable ? 'R' : ''}{characteristic.isWritableWithResponse ? 'W' : ''}{characteristic.isNotifiable ? 'N' : ''}
      </Text>
      <View style={styles.charActions}>
        {characteristic.isReadable && (
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: '#4CAF50' }]}
            onPress={() => readCharacteristic(characteristic)}
          >
            <Text style={styles.actionButtonText}>Read</Text>
          </TouchableOpacity>
        )}
        {characteristic.isWritableWithResponse && (
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: '#2196F3' }]}
            onPress={() => writeCharacteristic(characteristic)}
          >
            <Text style={styles.actionButtonText}>Write</Text>
          </TouchableOpacity>
        )}
        {characteristic.isNotifiable && (
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: '#FF9800' }]}
            onPress={() => subscribeToNotifications(characteristic)}
          >
            <Text style={styles.actionButtonText}>Subscribe</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  return (
    <ScrollView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>BLE Device Scanner</Text>
        <Text style={styles.bluetoothState}>
          Bluetooth: {bluetoothState}
        </Text>
      </View>

      {/* Scan Controls */}
      <View style={styles.scanSection}>
        <TouchableOpacity
          style={[styles.scanButton, isScanning && styles.scanButtonActive]}
          onPress={isScanning ? stopScan : startScan}
          disabled={bluetoothState !== 'PoweredOn'}
        >
          <Text style={styles.scanButtonText}>
            {isScanning ? 'Stop Scanning' : 'Start Scanning'}
          </Text>
        </TouchableOpacity>
        {isScanning && (
          <View style={styles.scanningIndicator}>
            <ActivityIndicator size="small" color="#2196F3" />
            <Text style={styles.scanningText}>Scanning for devices...</Text>
          </View>
        )}
      </View>

      {/* Connected Device Info */}
      {connectedDevice && (
        <View style={styles.connectedSection}>
          <Text style={styles.sectionTitle}>Connected Device</Text>
          <View style={styles.connectedDevice}>
            <Text style={styles.connectedDeviceName}>
              {connectedDevice.name || 'Unknown Device'}
            </Text>
            <TouchableOpacity
              style={styles.disconnectButton}
              onPress={disconnectDevice}
            >
              <Text style={styles.disconnectButtonText}>Disconnect</Text>
            </TouchableOpacity>
          </View>

          {/* Data Input */}
          <View style={styles.dataInputSection}>
            <Text style={styles.inputLabel}>Data to Send:</Text>
            <TextInput
              style={styles.textInput}
              value={dataToSend}
              onChangeText={setDataToSend}
              placeholder="Enter data to send"
            />
          </View>

          {/* Characteristics */}
          <Text style={styles.sectionTitle}>Characteristics</Text>
          {characteristics.map(renderCharacteristic)}
        </View>
      )}

      {/* Device List */}
      {!connectedDevice && (
        <View style={styles.deviceSection}>
          <Text style={styles.sectionTitle}>
            Discovered Devices ({devices.length})
          </Text>
          {devices.map(renderDevice)}
        </View>
      )}

      {/* Data Log */}
      {receivedData.length > 0 && (
        <View style={styles.dataLogSection}>
          <Text style={styles.sectionTitle}>Data Log</Text>
          {receivedData.slice(-10).reverse().map((item) => (
            <View key={item.id} style={styles.dataLogItem}>
              <View style={styles.dataLogHeader}>
                <Text style={[styles.dataLogType, { 
                  color: item.type === 'read' ? '#4CAF50' : 
                         item.type === 'write' ? '#2196F3' : '#FF9800' 
                }]}>
                  {item.type.toUpperCase()}
                </Text>
                <Text style={styles.dataLogTime}>{item.timestamp}</Text>
              </View>
              <Text style={styles.dataLogData}>{item.data}</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    backgroundColor: '#2196F3',
    padding: 20,
    alignItems: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
  },
  bluetoothState: {
    fontSize: 16,
    color: 'white',
    marginTop: 5,
  },
  scanSection: {
    padding: 20,
    alignItems: 'center',
  },
  scanButton: {
    backgroundColor: '#4CAF50',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 10,
  },
  scanButtonActive: {
    backgroundColor: '#f44336',
  },
  scanButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  scanningIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 15,
  },
  scanningText: {
    marginLeft: 10,
    color: '#666',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
    color: '#333',
  },
  deviceSection: {
    padding: 20,
  },
  deviceItem: {
    backgroundColor: 'white',
    padding: 15,
    borderRadius: 10,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  deviceName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  deviceId: {
    fontSize: 12,
    color: '#666',
    marginTop: 5,
  },
  rssi: {
    fontSize: 12,
    color: '#666',
  },
  connectedSection: {
    padding: 20,
  },
  connectedDevice: {
    backgroundColor: '#E8F5E8',
    padding: 15,
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  connectedDeviceName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2E7D32',
  },
  disconnectButton: {
    backgroundColor: '#f44336',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 5,
  },
  disconnectButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  dataInputSection: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 5,
    color: '#333',
  },
  textInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 5,
    padding: 10,
    backgroundColor: 'white',
  },
  characteristicItem: {
    backgroundColor: 'white',
    padding: 15,
    borderRadius: 10,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  charUuid: {
    fontSize: 12,
    color: '#666',
    fontFamily: 'monospace',
  },
  charProperties: {
    fontSize: 12,
    color: '#666',
    marginTop: 5,
  },
  charActions: {
    flexDirection: 'row',
    marginTop: 10,
  },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 5,
    marginRight: 10,
  },
  actionButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  dataLogSection: {
    padding: 20,
  },
  dataLogItem: {
    backgroundColor: 'white',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    borderLeftWidth: 4,
    borderLeftColor: '#2196F3',
  },
  dataLogHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  dataLogType: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  dataLogTime: {
    fontSize: 12,
    color: '#666',
  },
  dataLogData: {
    fontSize: 14,
    color: '#333',
    fontFamily: 'monospace',
  },
});

export default App;