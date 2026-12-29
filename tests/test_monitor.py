import datetime as dt
import tempfile
import unittest
from pathlib import Path
from zoneinfo import ZoneInfo
from unittest.mock import patch
from collector.monitor import Store, delta, stats_for, collect_once, bucket, publish, docker_get
import json

ID="a"*64
def container(name="demo", mode="bridge", id=ID,state="running"):
    return {"Id":id,"Names":["/"+name],"State":state,"HostConfig":{"NetworkMode":mode}}
def stat(rx=100,tx=200):
    return {"networks":{"eth0":{"rx_bytes":rx,"tx_bytes":tx}},
            "cpu_stats":{"cpu_usage":{"total_usage":50},"system_cpu_usage":1000,"online_cpus":4},
            "precpu_stats":{"cpu_usage":{"total_usage":25},"system_cpu_usage":900},
            "memory_stats":{"usage":1000,"limit":2000,"stats":{"inactive_file":100}},
            "blkio_stats":{"io_service_bytes_recursive":[{"op":"read","value":15},{"op":"write","value":30}]}}
class MonitorTests(unittest.TestCase):
    def test_measurements(self):
        r=stats_for(container(),stat(0,200))
        self.assertEqual((r["rx"],r["tx"],r["cpu"],r["mem"],r["read"],r["write"]),(0,200,100,900,15,30))
        self.assertEqual(stats_for(container(mode="host"),stat())["networkStatus"],"shared")
        self.assertIsNone(stats_for(container(mode="container:other"),stat())["rx"])
        self.assertEqual(stats_for(container(mode="none"),stat())["networkStatus"],"none")
        self.assertIsNone(stats_for(container(),None)["cpu"])
    def test_delta_baseline_reset_pause_and_restart(self):
        old=stats_for(container(),stat(100,200));old["time"]=100
        new=stats_for(container(),stat(150,300))
        self.assertEqual(delta(old,new,115,15),(50,100,15))
        self.assertIsNone(delta(None,new,115,15))
        self.assertIsNone(delta(old,new,160,15))
        self.assertIsNone(delta(old,stats_for(container(),stat(10,1)),115,15))
        self.assertIsNone(delta(old,stats_for(container(id="b"*64),stat(150,300)),115,15))
        self.assertIsNone(delta(old,stats_for(container(mode="host"),stat(150,300)),115,15))
    def test_store_persistence_retention_and_timezone(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"test.sqlite3";zone=ZoneInfo("Asia/Shanghai")
            now=int(dt.datetime(2026,12,29,1,0,tzinfo=zone).timestamp())
            s=Store(p,zone,31)
            with s.db:
                s.add("a","demo",now-40*86400,10,5)
                s.add("a","demo",now,100,200)
                s.add("a","demo",now+10,50,0)
            s.purge(now+20);s.db.close()
            reopened=Store(p,zone,31)
            summary=reopened.summary("a",now+20)
            self.assertEqual(summary["total"],{"rx":160,"tx":205})
            self.assertEqual(summary["today"],{"rx":150,"tx":200})
            self.assertEqual(summary["month"],{"rx":150,"tx":200})
            self.assertEqual(len(reopened.history("a",now+20)["day"]),1)
            self.assertEqual(bucket(now,"day",zone),int(dt.datetime(2026,12,29,tzinfo=zone).timestamp()))
            reopened.db.close()
            with self.assertRaises(RuntimeError): Store(p,ZoneInfo("UTC"),31)
    def test_synthetic_collection_shared_name_and_removed(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d);(out/"history").mkdir();proc=out/"proc";proc.mkdir()
            (proc/"stat").write_text("cpu 10 0 5 100 0 0 0 0\n");(proc/"meminfo").write_text("MemTotal: 1000 kB\nMemAvailable: 800 kB\n")
            s=Store(out/"test.sqlite3",ZoneInfo("UTC"))
            one=container();data=[one]
            def fake(_,path):return data if path.startswith("/containers/json") else stat(fake.rx,200)
            fake.rx=100
            with patch("collector.monitor.docker_get",fake):
                prev,host=collect_once("fixture",{},s,out,15,proc,None,True)
                key=next(iter(prev))
                prev[key]["time"]-=15;fake.rx=200
                prev,host=collect_once("fixture",prev,s,out,15,proc,host,True)
                row=json.loads((out/"latest.json").read_text())["containers"][0]
                self.assertEqual(row["total"],{"rx":100,"tx":0})
                self.assertGreater(row["rxRate"],0)
                self.assertEqual(json.loads((out/"history"/(key+".json")).read_text())["history"]["five"][0]["rx"],100)
                data.append(container("shared","container:demo","b"*64))
                prev,host=collect_once("fixture",prev,s,out,15,proc,host,True)
                self.assertTrue(all(r["networkStatus"]=="shared" for r in json.loads((out/"latest.json").read_text())["containers"]))
                data.clear()
                collect_once("fixture",prev,s,out,15,proc,host,True)
                self.assertEqual(json.loads((out/"latest.json").read_text())["containers"][0]["state"],"removed")
            s.db.close()
        with self.assertRaises(ValueError):docker_get("/never","/containers/create")
if __name__=="__main__":unittest.main()
