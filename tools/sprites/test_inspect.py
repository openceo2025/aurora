"""幾何の試験。DINOv2・GPU・通信は使わない。"""
import unittest
import numpy as np
from PIL import Image, ImageDraw
from image_inspect import geometry, dhash


class ImageGeometryTest(unittest.TestCase):
    def test_empty_background_is_not_a_person(self):
        with self.assertRaises(ValueError):
            geometry(Image.new('RGB',(100,100),'#ff00ff'), np.array([255,0,255]))

    def test_foreground_and_clutter(self):
        image=Image.new('RGB',(100,100),'#ff00ff')
        ImageDraw.Draw(image).rectangle((20,10,79,89), fill='navy')
        bbox,border,ratio=geometry(image,np.array([255,0,255]))
        np.testing.assert_allclose(bbox,[.2,.1,.8,.9])
        self.assertEqual(border,1)
        self.assertAlmostEqual(ratio,.48)
        ImageDraw.Draw(image).rectangle((0,0,99,2),fill='black')
        self.assertLess(geometry(image,np.array([255,0,255]))[1],1)
        self.assertEqual(len(dhash(image)),16)


if __name__=='__main__':
    unittest.main()
